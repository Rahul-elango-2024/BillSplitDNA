import apiClient from "./client";

export async function getExpenseSplit(groupId, expenseId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/expenses/${expenseId}/split`);
  return data;
}

export async function saveExpenseSplit(groupId, expenseId, payload) {
  const { data } = await apiClient.post(
    `/api/groups/${groupId}/expenses/${expenseId}/split`,
    payload
  );
  return data;
}
