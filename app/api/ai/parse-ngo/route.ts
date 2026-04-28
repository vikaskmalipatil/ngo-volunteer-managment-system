import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

// ─── Types ──────────────────────────────────────────────────────────────────
export interface ParsedNGOReport {
  title?: string; // New field
  task_type: "medical" | "food distribution" | "education" | "rescue" | "logistics" | "other";
  urgency: "low" | "medium" | "high";
  people_required: number;
  location: string;
  skills_required: string[];
  description_summary: string;
  priority_score: number;
  source: "gemini" | "fallback";
}

// ─── Rule-Based Logic (Primary & Reliable) ───────────────────────────────────
function processLocalLogic(text: string): Omit<ParsedNGOReport, "source"> {
  const lowText = text.toLowerCase();
  
  // 1. Task Type
  let task_type: ParsedNGOReport["task_type"] = "other";
  if (lowText.match(/med|doctor|nurse|health|injury|sick|hospital/)) task_type = "medical";
  else if (lowText.match(/food|water|hunger|meal|ration|eat/)) task_type = "food distribution";
  else if (lowText.match(/teach|school|book|student|learn|education/)) task_type = "education";
  else if (lowText.match(/rescue|save|trap|flood|fire|stuck|evac/)) task_type = "rescue";
  else if (lowText.match(/truck|move|transport|delivery|logistics|ship/)) task_type = "logistics";

  // 2. Urgency
  let urgency: ParsedNGOReport["urgency"] = "low";
  if (lowText.match(/urgent|immediately|critical|emergency|now|asap/)) urgency = "high";
  else if (lowText.match(/soon|needed|required|plan/)) urgency = "medium";

  // 3. People (Regex)
  const numMatch = text.match(/\d+/);
  const people_required = numMatch ? parseInt(numMatch[0], 10) : 5;

  // 4. Location (Pattern)
  const locMatch = text.match(/(?:in|at|near|area of)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/);
  const location = locMatch ? locMatch[1] : "Unknown Location";

  // 5. Skills mapping
  const skillMap: Record<string, string[]> = {
    medical: ["medical knowledge", "first aid"],
    "food distribution": ["logistics", "heavy lifting"],
    education: ["teaching", "communication"],
    rescue: ["search and rescue", "physical fitness"],
    logistics: ["driving", "organization"],
    other: ["general assistance"],
  };
  const skills_required = skillMap[task_type] || ["general assistance"];

  // 6. Priority Score
  let score = urgency === "high" ? 8 : urgency === "medium" ? 5 : 2;
  if (people_required > 10) score += 2;

  // 7. Fallback Creative Fields
  const title = `${task_type.charAt(0).toUpperCase() + task_type.slice(1)} support in ${location}`;
  const description_summary = text.split(/[.!?]/)[0].substring(0, 120) + "...";

  return {
    title,
    task_type,
    urgency,
    people_required,
    location,
    skills_required,
    description_summary,
    priority_score: Math.min(10, score),
  };
}

// ─── Lightweight Gemini (Title & Summary Only) ──────────────────────────────
async function getCreativeFields(text: string, apiKey: string): Promise<{ title: string; description_summary: string } | null> {
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-1.5-flash",
      generationConfig: { temperature: 0.1, maxOutputTokens: 150 },
    });

    const prompt = `Generate a short title and 1-sentence summary for this NGO need. Return ONLY JSON:
    {"title": "string", "description_summary": "string"}
    Need: """${text}"""`;

    const result = await model.generateContent(prompt);
    const rawText = result.response.text().replace(/```json|```/gi, "").trim();
    const parsed = JSON.parse(rawText);
    
    if (parsed.title && parsed.description_summary) return parsed;
    return null;
  } catch {
    return null; // Silent fail
  }
}

// ─── Route Handler ───────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body?.text) return NextResponse.json({ error: "Missing text" }, { status: 400 });

    const text: string = body.text.trim();
    const apiKey = process.env.GEMINI_API_KEY;

    // 1. Process structured data locally (Reliable)
    const report = processLocalLogic(text);

    // 2. Attempt Gemini for creative fields (Title/Summary)
    if (apiKey) {
      console.log("[parse-ngo] Requesting creative fields from Gemini...");
      const creative = await getCreativeFields(text, apiKey);
      
      if (creative) {
        return NextResponse.json({
          data: { ...report, ...creative },
          source: "gemini"
        });
      }
    }

    // 3. Failover to full local logic
    console.log("[parse-ngo] Using rule-based creative fields.");
    return NextResponse.json({
      data: report,
      source: "fallback"
    });

  } catch (err: any) {
    console.error("[parse-ngo] Global error:", err);
    return NextResponse.json({ 
      error: "Internal server error",
      data: processLocalLogic(req.body ? (await req.json()).text : "") // Absolute fallback
    }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ error: "Use POST" }, { status: 405 });
}
