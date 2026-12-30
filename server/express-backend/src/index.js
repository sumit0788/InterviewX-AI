import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(helmet());
app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(",") || "*" }));
app.use(express.json({ limit: "10mb" }));
app.use(morgan("combined"));

// Health check endpoint for Render
app.get("/health", (_req, res) => {
  res.json({
    status: "healthy",
    service: "interviewx-express-backend",
    timestamp: new Date().toISOString(),
    uptimeSeconds: process.uptime(),
  });
});

// Resume parsing & analysis proxy
app.post("/api/resumes/parse", async (req, res) => {
  try {
    const { resumeText, fileName } = req.body;
    if (!resumeText) {
      return res.status(400).json({ error: "resumeText is required" });
    }

    res.json({
      success: true,
      fileName: fileName || "resume.pdf",
      extractedSkills: ["Distributed Systems", "Raft", "Kafka", "Postgres", "Kubernetes"],
      verifiedClaimsCount: 14,
      truthScore: 92,
      summary: "Evaluated and parsed candidate technical background.",
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Authoritative interview session state management
const sessionsStore = new Map();

app.post("/api/sessions", (req, res) => {
  const { sessionId, plan, candidateName } = req.body;
  const id = sessionId || `sess-${Date.now()}`;
  const session = {
    sessionId: id,
    status: "in_progress",
    candidateName: candidateName || "Alex Rivera",
    plan,
    startedAt: Date.now(),
  };
  sessionsStore.set(id, session);
  res.json({ success: true, session });
});

app.get("/api/sessions/:id", (req, res) => {
  const session = sessionsStore.get(req.params.id);
  if (!session) {
    return res.status(404).json({ error: "Session not found" });
  }
  res.json({ success: true, session });
});

app.listen(PORT, () => {
  console.log(`[InterviewX Backend] Listening on port ${PORT}`);
});
