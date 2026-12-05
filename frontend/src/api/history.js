import apiClient from "./client";

export async function listHistory(params = {}) {
  const cleanParams = {};
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== "") {
      cleanParams[key] = val;
    }
  });
  const { data } = await apiClient.get("/api/history", { params: cleanParams });
  return data;
}

export async function listGroupHistory(groupId, params = {}) {
  const cleanParams = {};
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== "") {
      cleanParams[key] = val;
    }
  });
  const { data } = await apiClient.get(`/api/groups/${groupId}/history`, {
    params: cleanParams,
  });
  return data;
}
