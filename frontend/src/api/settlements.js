import apiClient from "./client";

export async function listSettlements(groupId, params = {}) {
  const cleanParams = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      cleanParams[k] = v;
    }
  });
  const { data } = await apiClient.get(`/api/groups/${groupId}/settlements`, {
    params: cleanParams,
  });
  return data;
}

export async function getSettlementDetails(groupId, settlementId) {
  const { data } = await apiClient.get(`/api/groups/${groupId}/settlements/${settlementId}`);
  return data;
}

export async function recordSettlement(groupId, payload) {
  const { data } = await apiClient.post(`/api/groups/${groupId}/settlements`, payload);
  return data;
}

export async function completeSettlement(groupId, settlementId) {
  const { data } = await apiClient.post(
    `/api/groups/${groupId}/settlements/${settlementId}/complete`
  );
  return data;
}

export async function cancelSettlement(groupId, settlementId) {
  const { data } = await apiClient.post(
    `/api/groups/${groupId}/settlements/${settlementId}/cancel`
  );
  return data;
}
