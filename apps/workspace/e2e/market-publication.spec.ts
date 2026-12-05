import { expect, test } from "@playwright/test";

test("ETL source shows publisher health and never queues adapter synchronization", async ({page}, testInfo) => {
  let mutation = "";
  await page.route("**/api/bff/workspaces/workspace-e2e/knowledge", route => route.fulfill({json:{workspace_id:"workspace-e2e",objects:[{knowledge_object_id:"snapshot-1",knowledge_object_type:"market_intelligence_snapshot",display_name:"Duka market snapshot",source_reference:"original-market-snapshot",source_type:"dbt",source_mode:"synchronized",publication_status:"published",revision_number:1,business_as_of_at:"2026-12-02T00:00:00Z",data_classification:"confidential",access_scope:"principal"}],collections:[],drafts:[],bindings:[],sources:[],events:[]}}));
  await page.route("**/api/bff/workspaces/workspace-e2e/operations/data-sources**", async route => {
    if (route.request().method() === "POST") {
      mutation = new URL(route.request().url()).pathname;
      expect(route.request().headers()["x-duka-csrf"]).toBeTruthy();
      return route.fulfill({json:{status:"success"}});
    }
    return route.fulfill({json:{sources:[{knowledge_source_id:"duka-etl", display_name:"Duka Market Intelligence", source_type:"dbt",source_mode:"synchronized",producer_kind:"etl_job", publication_profile:"duka_market_intelligence_pilot", status:"active",last_sync_status:"succeeded",active_objects:1,stale_objects:0}],connectors:[],collections:[]}});
  });
  await page.goto("/w/workspace-e2e/data-sources");
  await page.getByRole("tab",{name:"Synchronized",exact:true}).click();
  await expect(page.getByRole("cell").filter({hasText:"ETL publication"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Synchronize Duka Market Intelligence",exact:true})).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("market-source.png"),fullPage:true});
  await page.getByRole("button",{name:"Pause source",exact:true}).click();
  expect(mutation).toMatch(/\/duka-etl\/pause$/);
  await page.goto("/w/workspace-e2e/knowledge");
  await expect(page.getByRole("cell").filter({hasText:"Duka market snapshot"})).toBeVisible();
  await expect(page.getByText("original-market-snapshot",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Edit content",exact:true})).toBeDisabled();
  await page.screenshot({path:testInfo.outputPath("market-knowledge.png"),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
