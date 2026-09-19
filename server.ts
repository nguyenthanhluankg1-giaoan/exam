import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Route: Generate Quiz Questions
  app.post("/api/ai/generate-quiz", async (req, res) => {
    try {
      const { topic, count, types } = req.body;
      const prompt = `Generate a quiz with ${count} questions about "${topic}". 
      Question types can include: ${types.join(", ")}.
      Return the result as a JSON array of objects with the following structure:
      {
        "text": "question text",
        "type": "single_choice | multiple_choice | essay",
        "options": ["opt1", "opt2", "opt3", "opt4"], (only for choices)
        "correctAnswer": "index or array of indices or string",
        "points": 10
      }
      Ensure the response is strictly JSON.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json"
        }
      });

      res.json(JSON.parse(response.text));
    } catch (error: any) {
      console.error("AI Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // API Route: Essay Grading Helper
  app.post("/api/ai/grade-essay", async (req, res) => {
    try {
      const { question, answer } = req.body;
      const prompt = `Grade the following essay answer.
      Question: ${question}
      Answer: ${answer}
      Provide a score out of 10 and a brief feedback.
      Return JSON: { "score": number, "feedback": "string" }`;

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json"
        }
      });

      res.json(JSON.parse(response.text));
    } catch (error: any) {
      console.error("AI Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
