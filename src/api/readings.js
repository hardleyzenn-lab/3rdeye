import { apiRequest } from "@/api/client";

export async function generateReading(details) {
  const result = await apiRequest("/api/readings/generate", {
    method: "POST",
    body: details,
  });
  return result.text;
}

export async function saveThreeCardReading(reading) {
  return apiRequest("/api/readings/three-card", {
    method: "POST",
    body: reading,
  });
}
