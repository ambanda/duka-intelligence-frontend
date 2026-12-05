import { expect,test } from "@playwright/test";

test("Channels shows Gmail and Microsoft teams and opens their Inbox controls",async({page},testInfo)=>{
  const accounts=[{email_account_id:"mail_gmail",inbox_id:"hq_support",email_address:"hq@example.org",provider:"gmail",shop_id:"hq",status:"active",sync_enabled:true,connection_version:2},{email_account_id:"mail_microsoft",inbox_id:"east_support",email_address:"east@example.org",provider:"microsoft365",shop_id:"east",status:"active",sync_enabled:true,connection_version:3}];
  const inventory={inboxes:[{inbox_id:"hq_support",display_name:"HQ support",shop_id:"hq"},{inbox_id:"east_support",display_name:"East support",shop_id:"east"}],email_accounts:accounts,staff:[],can_manage:true};
  await page.route("**/api/bff/workspaces/workspace-e2e/channels",route=>route.fulfill({json:{channels:[],pending_onboarding_sessions:[]}}));
  await page.route("**/api/bff/workspaces/workspace-e2e/inbox**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(route.request().method()==="POST"){
      expect(route.request().headers()["x-duka-csrf"]).toBeTruthy();expect(route.request().postDataJSON()).toMatchObject({action:"disconnect",expected_version:2});
      accounts[0].status="disabled";return route.fulfill({json:{status:"success"}});
    }
    if(path.endsWith("/threads"))return route.fulfill({json:{threads:[]}});
    if(path.endsWith("/email/providers"))return route.fulfill({json:{providers:[],shops:[]}});
    return route.fulfill({json:inventory});
  });
  await page.goto("/w/workspace-e2e/channels");
  await expect(page.getByRole("region",{name:"Email channels"})).toContainText("hq@example.org");
  await expect(page.getByRole("region",{name:"Email channels"})).toContainText("East support");
  await page.screenshot({path:testInfo.outputPath("email-channel-list.png"),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole("link",{name:"Manage hq@example.org",exact:true}).click();
  await page.waitForURL("**/w/workspace-e2e/inbox?settings=1",{timeout:30_000});
  await expect(page.getByRole("heading",{name:"Inbox settings",exact:true})).toBeVisible();
  page.on("dialog",dialog=>void dialog.accept());
  await page.getByRole("button",{name:"Disconnect",exact:true}).first().click();
  await expect(page.getByText("gmail / disabled",{exact:true})).toBeVisible();
});

test("connects a team mailbox without technical identifiers and shows provider readiness",async({page},testInfo)=>{
  let submitted:Record<string,unknown>|undefined;
  await page.route("**/api/bff/workspaces/workspace-e2e/inbox**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith("/email/providers"))return route.fulfill({json:{providers:[{provider:"gmail",ready:false,reason:"provider_not_configured"},{provider:"microsoft365",ready:true,reason:null}],shops:[{shop_id:"hq",display_name:"Head Office"},{shop_id:"east",display_name:"East Branch"}],current_principal_id:"principal-e2e"}});
    if(path.endsWith("/onboarding/prepare")){
      expect(route.request().headers()["x-duka-csrf"]).toBeTruthy();submitted=route.request().postDataJSON();
      return route.fulfill({json:{session_id:"email_connect_test"}});
    }
    if(path.includes("/email/connections/"))return route.fulfill({json:{session_id:"email_connect_test",status:"connected",provider:"microsoft365",shop_id:"east",inbox_id:"generated-inbox",email_account_id:"generated-account",error_code:null}});
    return route.fulfill({json:{inboxes:[],email_accounts:[],staff:[{principal_id:"principal-e2e",display_name:"Workspace administrator",workspace_wide:true},{principal_id:"east-staff",display_name:"East reception",shop_ids:["east"]},{principal_id:"hq-staff",display_name:"HQ reception",shop_ids:["hq"]}],can_manage:true}});
  });
  await page.goto("/w/workspace-e2e/channels/email/connect");
  await expect(page.getByText("Duka has not configured this provider yet.")).toBeVisible();
  await expect(page.getByRole("button",{name:"Connect Gmail",exact:true})).toBeDisabled();
  await page.getByRole("combobox",{name:"Provider",exact:true}).selectOption("microsoft365");
  await page.getByRole("combobox",{name:"Shop",exact:true}).selectOption("east");
  await page.getByLabel("East reception",{exact:true}).check();
  await expect(page.getByLabel("HQ reception",{exact:true})).toHaveCount(0);
  await page.getByRole("combobox",{name:"Primary assignee",exact:true}).selectOption("east-staff");
  await page.getByLabel("Team Inbox name",{exact:true}).fill("East support");
  await page.getByLabel("Mailbox label",{exact:true}).fill("East Microsoft mailbox");
  await expect(page.getByLabel("Existing credential reference",{exact:false})).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath("email-connect.png"),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole("button",{name:"Connect Microsoft 365",exact:true}).click();
  await expect(page.getByRole("link",{name:"Open Inbox",exact:true})).toBeVisible();
  expect(submitted).toMatchObject({provider:"microsoft365",shop_id:"east",member_principal_ids:["east-staff"],primary_principal_ids:["east-staff"],sync_policy:{mode:"new_only",days:30}});
  expect(submitted).not.toHaveProperty("email_account_id");expect(submitted).not.toHaveProperty("tenant_id");expect(submitted?.idempotency_key).toBeTruthy();
});
