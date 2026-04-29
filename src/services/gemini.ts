import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function verifyFace(referenceBase64: string, currentBase64: string): Promise<{ verified: boolean; confidence: number; reason: string }> {
  // Clean base64 strings
  const cleanRef = referenceBase64.split(',')[1] || referenceBase64;
  const cleanCurrent = currentBase64.split(',')[1] || currentBase64;

  const prompt = `
    Analyze these two images. Image 1 is the reference photo of an employee. Image 2 is a fresh capture from a time clock camera.
    Compare the faces in both images and determine if they belong to the same person.
    
    Return a boolean "verified", a "confidence" score (0 to 1), and a short "reason".
    Be strict. If the person is wearing a mask or it's clearly someone else, verified should be false.
    If it's the same person but with slight changes (beard, glasses), verified can be true but note it in reason.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite-preview", // Fast and efficient for vision
      contents: {
        parts: [
          { inlineData: { mimeType: "image/jpeg", data: cleanRef } },
          { inlineData: { mimeType: "image/jpeg", data: cleanCurrent } },
          { text: prompt }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verified: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
            reason: { type: Type.STRING }
          },
          required: ["verified", "confidence", "reason"]
        }
      }
    });

    const result = JSON.parse(response.text);
    return result;
  } catch (error) {
    console.error("Gemini Verification Error:", error);
    return { verified: false, confidence: 0, reason: "Error during verification" };
  }
}
