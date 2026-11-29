export type ContactIdentifier = { identifier_type: string; namespace: string; value: string; label: string; is_primary: boolean; is_shared: boolean; enabled: boolean };
export function extraIdentifiers(items: unknown, email: string, phone: string): ContactIdentifier[] {
  if (!Array.isArray(items)) return [];
  return items.filter(item => item && typeof item === "object").map(item => ({
    identifier_type: String(item.identifier_type), namespace: String(item.namespace || ""), value: String(item.value), label: String(item.label || ""),
    is_primary: false, is_shared: Boolean(item.is_shared), enabled: item.status !== "archived",
  })).filter(item => !(item.enabled && ((item.identifier_type === "email" && item.value === email) || (item.identifier_type === "phone" && item.value === phone))));
}
export function linkableChannels(channels: Record<string, unknown>[]) {
  return channels.filter(channel => channel.status === "active" && (channel.can_link_identity === true || (channel.can_link_identity === undefined && channel.transport_type === "meta_cloud_api")));
}
export function channelIdentifierType(channel: Record<string, unknown> | undefined) {
  return String(channel?.identifier_type || (channel?.channel_type === "email" ? "email" : "phone"));
}
