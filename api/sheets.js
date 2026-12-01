// Vercel Serverless Function: Fetches all required tabs via Google Sheets API v4
// Useful when keeping an API key on the server instead of exposing it client-side.

export default async function handler(req, res) {
  const spreadsheetId = process.env.SPREADSHEET_ID || "11gX3aZIzRUSjXj6O7cPUaq50JOpEneh6xVfCv3s4D2M";
  const apiKey = process.env.GOOGLE_SHEETS_API_KEY;

  if (!apiKey) {
    return res.status(400).json({
      error: "GOOGLE_SHEETS_API_KEY not configured on server. Using direct client-side Google Sheets connector."
    });
  }

  const tabs = [
    "Target",
    "main sheet - refined",
    "HIT 2 Handover",
    "NPS",
    "ARR Achieved",
    "SpendbyLive",
    "Roaster"
  ];

  try {
    const rangesQuery = tabs.map(t => `ranges=${encodeURIComponent(`'${t}'!A1:Z1000`)}`).join("&");
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${rangesQuery}&key=${apiKey}`;

    const response = await fetch(url);
    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: "Google Sheets API error", details: errText });
    }

    const data = await response.json();
    res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
