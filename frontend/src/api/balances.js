import apiClient from "./client";

export async function getGroupBalances(groupId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/balances`);
  return data;
}

export async function getGroupBalanceSummary(groupId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/balances/summary`);
  return data;
}

export async function getGroupDebts(groupId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/debts`);
  return data;
}
