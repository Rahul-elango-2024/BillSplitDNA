import apiClient from "./client";

export async function listGroups() {
  const { data } = await apiClient.get("/api/groups");
  return data;
}

export async function createGroup(payload) {
  const { data } = await apiClient.post("/api/groups", payload);
  return data;
}

export async function getGroupDetails(groupId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}`);
  return data;
}

export async function updateGroup(groupId, payload) {
  const { data } = await apiClient.put(`/api/groups/${groupId}`, payload);
  return data;
}

export async function deleteGroup(groupId) {
  const { data } = await apiClient.delete(`/api/groups/${groupId}`);
  return data;
}

export async function listGroupMembers(groupId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/members`);
  return data;
}

export async function addGroupMember(groupId, email) {
  const { data } = await apiClient.post(`/api/groups/${groupId}/members`, { email });
  return data;
}

export async function removeGroupMember(groupId, userId) {
  const { data } = await apiClient.delete(`/api/groups/${groupId}/members/${userId}`);
  return data;
}
