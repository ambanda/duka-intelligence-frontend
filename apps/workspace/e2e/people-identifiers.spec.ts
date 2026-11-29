import {test,expect} from "@playwright/test";
test("People creates an email-only customer then adds phone and email reachability",async ({page},testInfo) => {
  const contacts:Record<string,unknown>[]=[];
  await page.route("**/api/bff/workspaces/workspace-e2e/operations/**",async route => {
    const req=route.request(),path=new URL(req.url()).pathname;
    if(path.endsWith("/channels")) return route.fulfill({json:{channels:[
      {channel_id:"mail-a",channel_type:"email",display_name:"Duka support",status:"active",can_link_identity:true,identifier_type:"email",can_send_template:false},
      {channel_id:"wa-a",channel_type:"whatsapp",transport_type:"meta_cloud_api",display_name:"Duka WhatsApp",status:"active",can_link_identity:true,identifier_type:"phone",can_send_template:true},
    ]}});
    if(req.method()==="POST" || req.method()==="PUT") {
      const body=req.postDataJSON();
      expect(req.headers()["x-duka-csrf"]).toBeTruthy();
      if(!contacts.length) expect(body).toMatchObject({email:"amina@example.org",phone_number_e164:null,identity:null});
      else expect(body).toMatchObject({phone_number_e164:"+254700000001",identity:{channel_id:"mail-a",identifier_type:"email",value:"amina@example.org",marketing_consent:null}});
      const item={...body,relationships:["customer"],contact_id:"person-a",status:"active",version:contacts.length+1,membership_version:contacts.length+1,
        contact_identifiers:[{identifier_type:"email",value:body.email,is_primary:true,status:"active"},...(body.phone_number_e164?[{identifier_type:"phone",value:body.phone_number_e164,is_primary:true,status:"active"}]:[])],identities:[],conversations:[]};
      contacts.splice(0,contacts.length,item);return route.fulfill({json:item});
    }
    if(path.endsWith("/people/person-a"))return route.fulfill({json:contacts[0]});
    return route.fulfill({json:{contacts,categories:["vip"],staff:[],next_cursor:null}});
  });
  await page.goto("/w/workspace-e2e/users");
  await page.getByRole("button",{name:"Add contact",exact:true}).click();
  let dialog=page.getByRole("dialog");
  await dialog.getByLabel("Name",{exact:true}).fill("Amina");
  await dialog.getByLabel("Email",{exact:true}).fill("amina@example.org");
  await dialog.getByRole("checkbox",{name:"Customer",exact:true}).check();
  await dialog.getByRole("checkbox",{name:"vip",exact:true}).check();
  await dialog.getByRole("button",{name:"Save contact",exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("amina@example.org",{exact:true}).first()).toBeVisible();
  await page.getByRole("button",{name:"Amina",exact:true}).click();
  await page.getByRole("button",{name:"Edit contact",exact:true}).click();
  dialog=page.getByRole("dialog");
  await dialog.getByLabel("Phone number",{exact:true}).fill("+254700000001");
  await dialog.getByLabel("Link communication channel",{exact:true}).check();
  await dialog.getByRole("combobox",{name:"Channel",exact:true}).selectOption("mail-a");
  await expect(dialog.getByText("I hold evidence of marketing permission",{exact:true})).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath("people-email-phone.png"),fullPage:true});
  await dialog.getByRole("button",{name:"Save contact",exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("+254700000001",{exact:true}).first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
