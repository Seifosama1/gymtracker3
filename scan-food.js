// Vercel Serverless Function — Gemini food scan proxy
// POST /api/scan-food
// Body: { imageBase64: string, mimeType: string }
// Returns: { name, calories, protein, carbs, fats, fiber, notes }

export default async function handler(req, res) {
  // CORS — allow your own domain only in production
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }

  const { imageBase64, mimeType = 'image/jpeg' } = req.body || {};
  if (!imageBase64) { res.status(400).json({ error: 'imageBase64 is required' }); return; }

  const apiKey = process.env.GEMINI_API_KEY || 'AQ.Ab8RN6L04qDlreRQH8gRSogaZe6H8zwHa-eJKmeXnAK5XySFLw';

  const prompt = `You are a precise nutrition analyst. Analyze this food image and return ONLY a valid JSON object with these exact fields:
{
  "name": "food name (be specific, e.g. 'Grilled Chicken Breast 150g')",
  "calories": <number, kcal per serving shown>,
  "protein": <number, grams>,
  "carbs": <number, grams>,
  "fats": <number, grams>,
  "fiber": <number, grams or null if unknown>,
  "servingSize": "<estimated portion, e.g. '1 plate ~350g'>",
  "confidence": "<high|medium|low>",
  "notes": "<brief note about estimation accuracy or multiple items>"
}
Return ONLY the JSON, no markdown, no explanation.`;

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inlineData: { mimeType, data: imageBase64 } }
            ]
          }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 512 }
        })
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error('[scan-food] Gemini error:', errText);
      res.status(502).json({ error: 'Gemini API error', detail: errText });
      return;
    }

    const geminiData = await geminiRes.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';

    // Strip markdown code fences if present
    const cleaned = rawText.replace(/```json|```/g, '').trim();
    let nutrition;
    try {
      nutrition = JSON.parse(cleaned);
    } catch {
      res.status(502).json({ error: 'Could not parse Gemini response', raw: rawText });
      return;
    }

    res.status(200).json(nutrition);
  } catch (err) {
    console.error('[scan-food] Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}
