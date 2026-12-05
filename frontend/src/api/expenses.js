import apiClient from "./client";

export const EXPENSE_CATEGORIES = [
  "Food & Dining",
  "Groceries",
  "Travel & Transport",
  "Accommodation",
  "Utilities & Bills",
  "Entertainment",
  "Shopping",
  "Healthcare",
  "General",
];

export async function listGroupExpenses(groupId, params = {}) {
  const cleanParams = {};
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== "") {
      cleanParams[key] = val;
    }
  });
  const { data } = await apiClient.get(`/api/groups/${groupId}/expenses`, {
    params: cleanParams,
  });
  return data;
}

export async function listAllExpenses(params = {}) {
  const cleanParams = {};
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== "") {
      cleanParams[key] = val;
    }
  });
  const { data } = await apiClient.get("/api/expenses", { params: cleanParams });
  return data;
}

export async function getExpenseDetails(groupId, expenseId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/expenses/${expenseId}`);
  return data;
}

export async function createExpense(groupId, payload) {
  const { data } = await apiClient.post(`/api/groups/${groupId}/expenses`, payload);
  return data;
}

export async function updateExpense(groupId, expenseId, payload) {
  const { data } = await apiClient.put(`/api/groups/${groupId}/expenses/${expenseId}`, payload);
  return data;
}

export async function deleteExpense(groupId, expenseId) {
  const { data } = await apiClient.delete(`/api/groups/${groupId}/expenses/${expenseId}`);
  return data;
}
