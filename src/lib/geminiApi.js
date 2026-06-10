const DEFAULT_GEMINI_MODELS = [
  import.meta.env.VITE_GEMINI_MODEL,
  'gemini-2.0-flash',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite'
].filter(Boolean);

const readErrorMessage = async (response) => {
  try {
    const errorData = await response.json();
    return errorData.error?.message || `Google API returned ${response.status}`;
  } catch {
    return `Google API returned ${response.status}`;
  }
};

export const askGemini = async (prompt, asJson = false) => {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) throw new Error('API Key is missing from environment variables.');

  const bodyConfig = {
    contents: [{ parts: [{ text: prompt }] }]
  };

  if (asJson) {
    bodyConfig.generationConfig = { responseMimeType: 'application/json' };
  }

  const errors = [];

  for (const model of DEFAULT_GEMINI_MODELS) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyConfig)
      });

      if (!response.ok) {
        errors.push(`${model}: ${await readErrorMessage(response)}`);
        continue;
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text;

      errors.push(`${model}: empty response`);
    } catch (error) {
      errors.push(`${model}: ${error.message}`);
    }
  }

  throw new Error(`Gemini request failed for all configured models. ${errors.join(' | ')}`);
};
