import { expect,it } from "vitest";
import { channelIdentifierType,extraIdentifiers,linkableChannels } from "@/lib/people/identifiers";
it("retains secondary, shared and archived identifiers without inventing verification", () => {
  const result=extraIdentifiers([
    {identifier_type:"email",value:"primary@example.org",is_primary:true,status:"active"},
    {identifier_type:"email",value:"shared@example.org",is_shared:true,status:"active"},
    {identifier_type:"phone",value:"+254700000001",status:"archived"},
  ],"primary@example.org","");
  expect(result).toHaveLength(2);
  expect(result[0]).toMatchObject({is_shared:true,enabled:true,is_primary:false});
  expect(result[1].enabled).toBe(false);
  expect(result[0]).not.toHaveProperty("verification_status");
});
it("uses server capabilities for new channels without assuming all channels use phones", () => {
  const channels=[
    {channel_type:"email",status:"active",can_link_identity:true,identifier_type:"email"},
    {channel_type:"messenger",status:"active",can_link_identity:true,identifier_type:"provider_id"},
    {channel_type:"unsupported",status:"active",can_link_identity:false},
    {channel_type:"email",status:"disabled",can_link_identity:true},
  ];
  expect(linkableChannels(channels)).toHaveLength(2);
  expect(channelIdentifierType(channels[1])).toBe("provider_id");
});
