import apiClient from "./client";

export async function uploadReceiptForOcr(groupId, file) {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await apiClient.post(`/api/groups/${groupId}/receipts/ocr`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 30000,
  });
  return data;
}

export async function listGroupReceipts(groupId, params = {}) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/receipts`, { params });
  return data;
}

export async function getReceiptDetails(groupId, receiptId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/receipts/${receiptId}`);
  return data;
}

export async function confirmReceiptExpense(groupId, receiptId, payload) {
  const { data } = await apiClient.post(
    `/api/groups/${groupId}/receipts/${receiptId}/confirm-expense`,
    payload
  );
  return data;
}

export async function linkReceiptToExpense(groupId, receiptId, expenseId) {
  const { data } = await apiClient.post(`/api/groups/${groupId}/receipts/${receiptId}/link`, {
    expense_id: expenseId,
  });
  return data;
}

export async function fetchReceiptBlob(groupId, receiptId, download = false) {
  const response = await apiClient.get(`/api/groups/${groupId}/receipts/${receiptId}/file`, {
    params: download ? { download: true } : undefined,
    responseType: "blob",
  });
  return response.data;
}
