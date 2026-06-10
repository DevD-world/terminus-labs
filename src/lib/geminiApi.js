export const askGemini = async (prompt, asJson = false) => {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) throw new Error("API Key is missing from environment variables.");

  const bodyConfig = {
    contents: [{ parts: [{ text: prompt }] }]
  };

  if (asJson) {
    bodyConfig.generationConfig = { responseMimeType: "application/json" };
  }

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyConfig)
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error?.message || "Failed to fetch from Google API");
  }

  const data = await response.json();
  return data.candidates[0].content.parts[0].text;
};