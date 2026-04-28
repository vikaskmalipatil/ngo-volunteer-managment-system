import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import https from "https";

export const runtime = "nodejs";

type TaskType = "medical" | "food distribution" | "education" | "rescue" | "logistics" | "other";
type Urgency = "low" | "medium" | "high";

type StructuredNeed = {
  title: string;
  task_type: TaskType;
  urgency: Urgency;
  people_required: number;
  location: string;
  skills_required: string[];
  description_summary: string;
  priority_score: number;
};

const MODEL_CANDIDATES = ["gemini-2.5-flash", "gemini-flash-latest"] as const;

const FALLBACK: StructuredNeed = {
  title: "New Need from Webpage",
  task_type: "other",
  urgency: "medium",
  people_required: 5,
  location: "Unknown",
  skills_required: ["general assistance"],
  description_summary: "Could not analyze the webpage automatically.",
  priority_score: 5,
};

function validateHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function extractPageTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  return decodeHtml(match[1]).replace(/\s+/g, " ").trim().slice(0, 120) || null;
}

function decodeHtml(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

function cleanHtml(html: string): string {
  return decodeHtml(html)
    // 1. Remove tags that contain UI/Metadata and their contents
    .replace(/<(script|style|noscript|svg|header|footer|nav)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    // 2. Remove comments
    .replace(/<!--[\s\S]*?-->/g, " ")
    // 3. Remove all other tags (keeping content)
    .replace(/<[^>]+>/g, " ")
    // 4. Remove JSON-like blobs (config data from CMS)
    .replace(/\{"[\s\S]{5,1000}?"\}/g, " ")
    .replace(/,"[a-zA-Z0-9_-]+":"[\s\S]{2,100}?"/g, " ")
    // 5. Cleanup whitespace
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 3000);
}

function detectTaskType(text: string): TaskType {
  const t = text.toLowerCase();
  if (/\b(medical|doctor|nurse|health|injury|hospital|medicine|ambulance)\b/.test(t)) return "medical";
  if (/\b(food|water|hunger|meal|ration|eat|hunger relief)\b/.test(t)) return "food distribution";
  if (/\b(teach|school|student|learn|education|books?|classroom)\b/.test(t)) return "education";
  if (/\b(rescue|save|stuck|flood|fire|evac|evacuate|disaster)\b/.test(t)) return "rescue";
  if (/\b(logistics|transport|delivery|truck|move|supply|distribution)\b/.test(t)) return "logistics";
  return "other";
}

function detectUrgency(text: string): Urgency {
  const t = text.toLowerCase();
  if (/\b(urgent|immediately|critical|emergency|asap|right now|now)\b/.test(t)) return "high";
  if (/\b(soon|needed|required|need|requires)\b/.test(t)) return "medium";
  return "low";
}

function extractPeopleRequired(text: string): number {
  const match = text.match(/\b(\d{1,4})\b/);
  if (!match) return 5;
  return Math.max(1, Math.min(500, Number(match[1])));
}

function extractLocation(text: string): string {
  const patterns = [
    /(?:in|at|near|from|for)\s+([A-Z][A-Za-z]*(?:\s+[A-Z][A-Za-z]*){0,3})/,
    /(?:in|at|near|from|for)\s+([a-z][a-z\s]{2,40})/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const loc = match[1].replace(/\s+/g, " ").trim();
      if (loc.length >= 2 && loc.length <= 60) return loc;
    }
  }

  return "Unknown";
}

function inferSkills(taskType: TaskType): string[] {
  const map: Record<TaskType, string[]> = {
    medical: ["first aid", "medical knowledge"],
    "food distribution": ["logistics", "food handling"],
    education: ["teaching", "communication"],
    rescue: ["search and rescue", "physical fitness"],
    logistics: ["driving", "coordination"],
    other: ["general assistance"],
  };
  return map[taskType];
}

function makeFallbackTitle(taskType: TaskType, location: string, pageTitle: string | null): string {
  if (pageTitle && pageTitle.trim()) return pageTitle.trim().slice(0, 80);
  if (location && location !== "Unknown") {
    return `${taskType.charAt(0).toUpperCase() + taskType.slice(1)} support in ${location}`;
  }
  return `${taskType.charAt(0).toUpperCase() + taskType.slice(1)} support needed`;
}

function buildFallback(cleanText: string, pageTitle: string | null): StructuredNeed {
  const task_type = detectTaskType(cleanText);
  const urgency = detectUrgency(cleanText);
  const people_required = extractPeopleRequired(cleanText);
  const location = extractLocation(cleanText);
  const skills_required = inferSkills(task_type);

  let priority_score = urgency === "high" ? 8 : urgency === "medium" ? 5 : 2;
  if (people_required >= 20) priority_score += 1;
  if (people_required >= 50) priority_score += 1;
  priority_score = Math.min(10, priority_score);

  const title = makeFallbackTitle(task_type, location, pageTitle);
  const summary = cleanText.split(/[.!?]/)[0].trim();

  return {
    title,
    task_type,
    urgency,
    people_required,
    location,
    skills_required,
    description_summary: summary
      ? `${summary.slice(0, 160)}${summary.length > 160 ? "..." : ""}`
      : FALLBACK.description_summary,
    priority_score,
  };
}

function extractJsonObject(raw: string): string | null {
  const cleaned = raw.replace(/```json|```/gi, "").trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) return null;
  return cleaned.slice(first, last + 1);
}

function safeParseStructured(raw: string): Partial<StructuredNeed> | null {
  try {
    const json = extractJsonObject(raw);
    if (!json) return null;
    const parsed = JSON.parse(json);

    if (!parsed || typeof parsed !== "object") return null;

    return {
      title: typeof parsed.title === "string" ? parsed.title.trim() : undefined,
      task_type: typeof parsed.task_type === "string" ? parsed.task_type : undefined,
      urgency: typeof parsed.urgency === "string" ? parsed.urgency : undefined,
      people_required: parsed.people_required != null ? Number(parsed.people_required) : undefined,
      location: typeof parsed.location === "string" ? parsed.location.trim() : undefined,
      skills_required: Array.isArray(parsed.skills_required)
        ? parsed.skills_required.map((s: unknown) => String(s).trim()).filter(Boolean)
        : undefined,
      description_summary: typeof parsed.description_summary === "string" ? parsed.description_summary.trim() : undefined,
      priority_score: parsed.priority_score != null ? Number(parsed.priority_score) : undefined,
    };
  } catch {
    return null;
  }
}

function normalizeStructured(
  base: StructuredNeed,
  partial: Partial<StructuredNeed> | null,
  pageTitle: string | null
): StructuredNeed {
  const task_type = (partial?.task_type as TaskType) ?? base.task_type;
  const urgency = (partial?.urgency as Urgency) ?? base.urgency;
  const location = partial?.location?.trim() || base.location;
  const title =
    partial?.title?.trim() ||
    makeFallbackTitle(task_type, location, pageTitle);

  const people_required = Number(partial?.people_required);
  const priority_score = Number(partial?.priority_score);

  return {
    title,
    task_type,
    urgency,
    people_required: Number.isFinite(people_required) && people_required > 0 ? people_required : base.people_required,
    location,
    skills_required:
      Array.isArray(partial?.skills_required) && partial!.skills_required!.length > 0
        ? partial!.skills_required!
        : base.skills_required,
    description_summary:
      partial?.description_summary?.trim() || base.description_summary,
    priority_score:
      Number.isFinite(priority_score) && priority_score > 0
        ? Math.min(10, Math.max(1, priority_score))
        : base.priority_score,
  };
}

async function analyzeWithGemini(cleanText: string, pageTitle: string | null, apiKey: string): Promise<StructuredNeed | null> {
  const genAI = new GoogleGenerativeAI(apiKey);

  const prompt = `
Extract structured NGO need data from the text below.

Return ONLY valid JSON with exactly these keys:
{
  "title": "string",
  "task_type": "medical | food distribution | education | rescue | logistics | other",
  "urgency": "low | medium | high",
  "people_required": number,
  "location": "string",
  "skills_required": ["string"],
  "description_summary": "string",
  "priority_score": number
}

Rules:
- Make the title short, human-friendly, and specific.
- Identify the location clearly if mentioned.
- If a field is unclear, infer a sensible value from context.
- Do not include markdown, explanations, or code fences.

Page title:
${pageTitle ?? "Unknown"}

Text:
${cleanText}
`.trim();

  for (const modelName of MODEL_CANDIDATES) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 320,
        },
      });

      const result = await model.generateContent(prompt);
      const raw = result.response.text();
      const partial = safeParseStructured(raw);
      if (!partial) continue;

      const fallbackBase = buildFallback(cleanText, pageTitle);
      return normalizeStructured(fallbackBase, partial, pageTitle);
    } catch (err: any) {
      const status = err?.status;
      const message = String(err?.message || "").toLowerCase();

      if (status === 404 || message.includes("not found")) {
        continue;
      }

      throw err;
    }
  }

  return null;
}

/**
 * Native https fetcher to bypass SSL verification and handle redirects.
 */
async function fetchHtmlWithSslBypass(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      },
      rejectUnauthorized: false,
      timeout: 10000,
    };

    const req = https.get(url, options, (res) => {
      // Handle redirects
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchHtmlWithSslBypass(new URL(res.headers.location, url).toString()).then(resolve).catch(reject);
      }

      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => resolve(data));
    });

    req.on("error", (err) => reject(err));
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Request timed out after 10s"));
    });
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.url !== "string") {
      return NextResponse.json({ error: "Invalid request. Provide a URL." }, { status: 400 });
    }

    const url = body.url.trim();
    if (!validateHttpUrl(url)) {
      return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
    }

    let html = "";
    try {
      html = await fetchHtmlWithSslBypass(url);
    } catch (fetchErr: any) {
      console.warn("[extract-link] Fetch failed:", fetchErr.message);
      return NextResponse.json({ error: `Failed to fetch content: ${fetchErr.message}` }, { status: 500 });
    }
    const pageTitle = extractPageTitle(html);
    const cleanText = cleanHtml(html);

    const apiKey = process.env.GEMINI_API_KEY;
    let structured: StructuredNeed | null = null;
    let source: "gemini" | "fallback" = "fallback";

    if (apiKey) {
      try {
        const geminiResult = await analyzeWithGemini(cleanText, pageTitle, apiKey);
        if (geminiResult) {
          structured = geminiResult;
          source = "gemini";
        }
      } catch (aiError) {
        console.warn("[extract-link] Gemini failed, using fallback:", aiError);
      }
    }

    if (!structured) {
      structured = buildFallback(cleanText, pageTitle);
      source = "fallback";
    }

    return NextResponse.json({
      text: cleanText,
      structured,
      source,
    });
  } catch (error) {
    console.error("[extract-link] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ error: "Use POST" }, { status: 405 });
}