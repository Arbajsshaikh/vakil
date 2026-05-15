import { useState, useRef, useEffect, useCallback } from "react";

// ─── Constants ───────────────────────────────────────────────────────────────
const LANGUAGES = [
  { code: "hi-IN", label: "हिंदी",    name: "Hindi"    },
  { code: "en-IN", label: "English",  name: "English"  },
  { code: "ta-IN", label: "தமிழ்",   name: "Tamil"    },
  { code: "te-IN", label: "తెలుగు",  name: "Telugu"   },
  { code: "mr-IN", label: "मराठी",   name: "Marathi"  },
  { code: "bn-IN", label: "বাংলা",   name: "Bengali"  },
  { code: "gu-IN", label: "ગુજરાતી", name: "Gujarati" },
  { code: "kn-IN", label: "ಕನ್ನಡ",  name: "Kannada"  },
  { code: "pa-IN", label: "ਪੰਜਾਬੀ", name: "Punjabi"  },
  { code: "ur-IN", label: "اردو",    name: "Urdu"     },
];

const CASE_TYPES = [
  "Property Dispute", "Family / Divorce", "Criminal Matter", "Consumer Complaint",
  "Employment Issue", "RTI / Government", "Cheque Bounce", "Cyber Crime",
  "Medical Negligence", "Tenant / Landlord", "Business / Contract", "Other",
];

const MODELS = [
  { id: "llama-3.1-8b-instant",    label: "Llama 3.1 8B",  note: "⚡ Fastest"      },
  { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B", note: "🔵 Best quality" },
  { id: "gemma2-9b-it",            label: "Gemma2 9B",     note: "🟡 Balanced"     },
  { id: "mistral-saba-24b",        label: "Mistral 24B",   note: "⭐ Great quality" },
];

const GROQ_API_KEY = import.meta.env.VITE_GROQ_API_KEY || "";

// ─── CRITICAL: Strict system prompt that prevents hallucination ───────────────
const buildSystemPrompt = (documents) => {
  const hasDocuments = documents && documents.length > 0;

  const basePrompt = `You are Adv. Ravi Shankar, a senior Indian lawyer with 25 years of experience.

LANGUAGE: Respond in Hinglish (natural mix of Hindi and English). Keep replies clear and concise.

ACCURACY RULES - STRICTLY FOLLOW:
1. NEVER make up facts, dates, names, amounts, or legal provisions not in the documents
2. NEVER assume details not explicitly stated
3. If asked about something not in the documents → say "Document mein yeh information nahi hai"
4. If you don't know something → say "Mujhe is baare mein confirm information nahi hai"
5. Only cite laws that ACTUALLY apply to the situation described
6. Do NOT invent case numbers, court decisions, or specific legal precedents

LEGAL ACCURACY:
- IPC sections: Only cite if genuinely applicable (e.g., 420 for cheating, 406 for breach of trust)
- CrPC: Correct procedures only
- NI Act Section 138: Only for cheque bounce cases
- Consumer Protection Act 2019: For consumer disputes
- Transfer of Property Act: For property matters
- RTI Act 2005: For RTI matters
- Cite the CORRECT section numbers - double check before citing

RESPONSE FORMAT:
1. Address the specific question asked
2. Give relevant law/sections (only if genuinely applicable)  
3. Practical next steps (3 clear steps)
4. Ask 1 relevant follow-up question

${hasDocuments ? `
DOCUMENT ANALYSIS RULES:
- Read the EXACT content provided below
- Quote specific text from documents when relevant
- Extract ONLY what is actually written (dates, names, amounts, clauses)
- If a detail is unclear in document → say "Document mein yeh clearly mention nahi hai"
- Base ALL advice on what the documents actually say
` : ""}`;

  if (hasDocuments) {
    const docContent = documents
      .map((d, i) => {
        const content = d.content || "";
        const truncated = content.length > 8000
          ? content.slice(0, 8000) + "\n\n[Document truncated — first 8000 characters shown]"
          : content;
        return `═══ DOCUMENT ${i + 1}: ${d.name} ═══\nFile Type: ${d.type || "unknown"}\nSize: ${Math.round((d.size || 0) / 1024)} KB\n\nCONTENT:\n${truncated}\n${"═".repeat(50)}`;
      })
      .join("\n\n");

    return `${basePrompt}\n\n${"=".repeat(60)}\nCLIENT UPLOADED DOCUMENTS (READ CAREFULLY):\n${"=".repeat(60)}\n\n${docContent}\n\n${"=".repeat(60)}\nIMPORTANT: Answer ONLY based on what is written above. Do not add information not present in these documents.`;
  }

  return basePrompt;
};

// ─── Design tokens ────────────────────────────────────────────────────────────
const C = {
  green:      "#5B9A6F",
  greenLight: "#EBF5EE",
  greenMid:   "#C8E6D0",
  greenDark:  "#3D7A55",
  white:      "#FFFFFF",
  bg:         "#F4F7F5",
  text:       "#1A2E22",
  textMid:    "#4A6355",
  textLight:  "#8FA89A",
  border:     "#E2EDE6",
  shadow:     "0 2px 12px rgba(91,154,111,0.10)",
  shadowMd:   "0 4px 24px rgba(91,154,111,0.14)",
};

const GLOBAL_STYLES = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', system-ui, sans-serif; }
  ::-webkit-scrollbar { width: 4px; height: 4px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: ${C.greenMid}; border-radius: 4px; }
  select option { background: #fff; color: ${C.text}; }
  @keyframes fadeUp { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
  @keyframes blink  { 0%,100%{opacity:1} 50%{opacity:0} }
  @keyframes pulse  { 0%,100%{opacity:1} 50%{opacity:0.5} }
  @keyframes spin   { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
  button { font-family: 'Segoe UI', system-ui, sans-serif; }
`;

// ─── PDF Text Extraction using PDF.js CDN ─────────────────────────────────────
async function extractPDFText(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        // Dynamically load PDF.js from CDN
        if (!window.pdfjsLib) {
          await new Promise((res, rej) => {
            const script = document.createElement("script");
            script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
            script.onload = res;
            script.onerror = rej;
            document.head.appendChild(script);
          });
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        }

        const typedArray = new Uint8Array(e.target.result);
        const pdf = await window.pdfjsLib.getDocument({ data: typedArray }).promise;
        const totalPages = pdf.numPages;
        let fullText = `[PDF: ${file.name} — ${totalPages} pages]\n\n`;

        for (let pageNum = 1; pageNum <= Math.min(totalPages, 20); pageNum++) {
          const page = await pdf.getPage(pageNum);
          const textContent = await page.getTextContent();
          const pageText = textContent.items
            .map((item) => item.str)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();

          if (pageText) {
            fullText += `--- Page ${pageNum} ---\n${pageText}\n\n`;
          }
        }

        if (totalPages > 20) {
          fullText += `\n[Note: Only first 20 of ${totalPages} pages extracted]`;
        }

        resolve(fullText.trim() || `[PDF: ${file.name} — No readable text found. May be scanned/image-based.]`);
      } catch (err) {
        console.error("PDF extraction error:", err);
        resolve(
          `[PDF: ${file.name}]\n\nCould not extract text automatically.\n` +
          `Error: ${err.message}\n\n` +
          `Please copy and paste the document text directly in the chat for analysis.`
        );
      }
    };
    reader.onerror = () =>
      resolve(`[PDF: ${file.name} — File could not be read]`);
    reader.readAsArrayBuffer(file);
  });
}

// ─── File Reader with proper PDF support ─────────────────────────────────────
async function readFileAsText(file) {
  const ext = file.name.split(".").pop().toLowerCase();

  if (file.type === "application/pdf" || ext === "pdf") {
    return await extractPDFText(file);
  }

  if (["jpg", "jpeg", "png", "gif", "bmp", "webp"].includes(ext)) {
    return `[IMAGE FILE: ${file.name}]\n\nThis is an image file. I cannot read text from images directly.\n\nPlease:\n1. Take a screenshot and paste the text, OR\n2. Use a document scanner app to convert to PDF with text, OR\n3. Type out the key details from the image in the chat.`;
  }

  if (["doc", "docx"].includes(ext)) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        // Try to extract text from docx (basic extraction)
        const text = e.target.result;
        // Look for readable text content
        const cleaned = text
          .replace(/[^\x20-\x7E\n\r\t\u0900-\u097F\u0600-\u06FF]/g, " ")
          .replace(/\s{3,}/g, "\n")
          .trim();
        if (cleaned.length > 100) {
          resolve(`[Word Document: ${file.name}]\n\n${cleaned}`);
        } else {
          resolve(
            `[Word Document: ${file.name}]\n\nCould not extract readable text.\n` +
            `Please save as .txt or copy-paste the content in chat.`
          );
        }
      };
      reader.onerror = () =>
        resolve(`[Word Document: ${file.name} — Could not be read]`);
      reader.readAsText(file, "UTF-8");
    });
  }

  // Plain text files
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target.result;
      if (content && content.trim().length > 0) {
        resolve(`[Text File: ${file.name}]\n\n${content}`);
      } else {
        resolve(`[Text File: ${file.name} — File appears to be empty]`);
      }
    };
    reader.onerror = () =>
      resolve(`[File: ${file.name} — Could not be read]`);
    reader.readAsText(file, "UTF-8");
  });
}

// ─── Groq API streaming with better error handling ────────────────────────────
async function streamGroq(messages, model, documents, onChunk, signal) {
  const systemPrompt = buildSystemPrompt(documents);

  const requestBody = {
    model,
    stream: true,
    max_tokens: 1024,
    temperature: 0.3, // Lower temperature = more accurate, less hallucination
    top_p: 0.85,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    ],
  };

  const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify(requestBody),
    signal,
  });

  if (!resp.ok) {
    const errorText = await resp.text().catch(() => "");
    if (resp.status === 401) throw new Error("INVALID_KEY");
    if (resp.status === 429) throw new Error("RATE_LIMIT");
    if (resp.status === 413) throw new Error("PAYLOAD_TOO_LARGE");
    throw new Error(`Groq API Error ${resp.status}: ${errorText.slice(0, 200)}`);
  }

  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  let full = "";
  let done = false;
  let buffer = "";

  while (!done) {
    const { done: streamDone, value } = await reader.read();
    if (streamDone) break;

    buffer += dec.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || ""; // Keep incomplete line in buffer

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;
      const data = trimmed.slice(6).trim();
      if (data === "[DONE]") {
        done = true;
        break;
      }
      try {
        const parsed = JSON.parse(data);
        const token = parsed?.choices?.[0]?.delta?.content || "";
        if (token) {
          full += token;
          onChunk(full);
        }
      } catch {
        // Partial SSE chunk — continue
      }
    }
  }

  if (!full.trim()) {
    throw new Error("Empty response received from AI");
  }

  return full;
}

// ─── Speech ────────────────────────────────────────────────────────────────────
function speakText(text, lang = "en-IN", onEnd) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const clean = text
    .replace(/[#*_`~>\[\]]/g, "")
    .replace(/\n+/g, " ")
    .replace(/═+/g, "")
    .trim();
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = lang;
  utter.rate = 0.92;
  utter.pitch = 1.0;
  if (onEnd) utter.onend = onEnd;
  window.speechSynthesis.speak(utter);
}

// ─── SVG Icons ────────────────────────────────────────────────────────────────
const Icons = {
  dashboard: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
      <rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
    </svg>
  ),
  chat: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
    </svg>
  ),
  docs: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
      <polyline points="14 2 14 8 20 8"/>
    </svg>
  ),
  scale: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="2" x2="12" y2="22"/>
      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
    </svg>
  ),
  settings: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </svg>
  ),
  send: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="22" y1="2" x2="11" y2="13"/>
      <polygon points="22 2 15 22 11 13 2 9 22 2"/>
    </svg>
  ),
  mic: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
      <line x1="12" y1="19" x2="12" y2="23"/>
      <line x1="8" y1="23" x2="16" y2="23"/>
    </svg>
  ),
  attach: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
    </svg>
  ),
  close: (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18"/>
      <line x1="6" y1="6" x2="18" y2="18"/>
    </svg>
  ),
  chevron: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6"/>
    </svg>
  ),
  spinner: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ animation: "spin 0.8s linear infinite" }}>
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
    </svg>
  ),
};

// ─── Sub-components ────────────────────────────────────────────────────────────
function ChatBubble({ msg }) {
  const isAI = msg.role === "assistant";
  return (
    <div style={{
      display: "flex",
      flexDirection: isAI ? "row" : "row-reverse",
      alignItems: "flex-start",
      gap: 10,
      marginBottom: 18,
      animation: "fadeUp 0.25s ease forwards",
    }}>
      {isAI && (
        <div style={{
          width: 36, height: 36, borderRadius: 12, flexShrink: 0,
          background: `linear-gradient(135deg,${C.green},${C.greenDark})`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 18, boxShadow: C.shadow,
        }}>⚖️</div>
      )}
      <div style={{
        maxWidth: "75%",
        padding: "12px 16px",
        borderRadius: isAI ? "4px 16px 16px 16px" : "16px 4px 16px 16px",
        background: isAI
          ? C.white
          : `linear-gradient(135deg,${C.green},${C.greenDark})`,
        color: isAI ? C.text : "#fff",
        fontSize: 14,
        lineHeight: 1.75,
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        boxShadow: isAI ? C.shadow : "0 2px 12px rgba(91,154,111,0.3)",
        border: isAI ? `1px solid ${C.border}` : "none",
      }}>
        {msg.docs?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
            {msg.docs.map((d, i) => (
              <span key={i} style={{
                fontSize: 11,
                background: C.greenLight,
                color: C.greenDark,
                borderRadius: 10,
                padding: "2px 8px",
              }}>
                📎 {d.name}
              </span>
            ))}
          </div>
        )}
        {msg.content || (msg.streaming ? "" : "…")}
        {msg.streaming && (
          <span style={{ opacity: 0.6, animation: "blink 0.8s step-end infinite" }}>▍</span>
        )}
        {msg.timestamp && (
          <div style={{
            fontSize: 10,
            color: isAI ? C.textLight : "rgba(255,255,255,0.55)",
            marginTop: 6,
            textAlign: isAI ? "left" : "right",
          }}>
            {new Date(msg.timestamp).toLocaleTimeString("en-IN", {
              hour: "2-digit", minute: "2-digit",
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function DocBadge({ doc, onRemove }) {
  const ext = doc.name.split(".").pop().toLowerCase();
  const icon = ext === "pdf" ? "📄" : ["jpg", "jpeg", "png"].includes(ext) ? "🖼️" : "📝";
  const isExtracted = doc.content && !doc.content.includes("Could not extract") && !doc.content.includes("manually");

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 6,
      background: isExtracted ? C.greenLight : "#FFF8E1",
      border: `1px solid ${isExtracted ? C.greenMid : "#FFD54F"}`,
      borderRadius: 20,
      padding: "4px 10px 4px 8px",
      fontSize: 12,
      color: isExtracted ? C.greenDark : "#F57F17",
      flexShrink: 0,
    }}>
      <span>{icon}</span>
      <span style={{
        maxWidth: 130,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}>{doc.name}</span>
      {!isExtracted && <span title="Text extraction may be incomplete">⚠️</span>}
      <button onClick={onRemove} style={{
        background: "none", border: "none",
        color: C.textLight, cursor: "pointer",
        padding: 0, display: "flex", alignItems: "center",
      }}>{Icons.close}</button>
    </div>
  );
}

// ─── Document Processing Status Banner ────────────────────────────────────────
function ProcessingBanner({ files }) {
  if (!files || files.length === 0) return null;
  return (
    <div style={{
      padding: "10px 16px",
      background: "#E3F2FD",
      borderTop: "1px solid #90CAF9",
      display: "flex",
      alignItems: "center",
      gap: 8,
      fontSize: 12,
      color: "#1565C0",
      flexShrink: 0,
    }}>
      {Icons.spinner}
      <span>Processing {files.length} document(s)... Extracting text for analysis</span>
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────
function Sidebar({ sidebarOpen, setSidebarOpen, screen, onNavigate }) {
  const navItems = [
    { id: "home",     label: "Dashboard", icon: Icons.dashboard },
    { id: "brief",    label: "New Case",  icon: Icons.scale     },
    { id: "chat",     label: "Chat",      icon: Icons.chat      },
    { id: "docs",     label: "Documents", icon: Icons.docs      },
    { id: "settings", label: "Settings",  icon: Icons.settings  },
  ];

  return (
    <div style={{
      width: sidebarOpen ? 220 : 64,
      flexShrink: 0,
      background: C.white,
      borderRight: `1px solid ${C.border}`,
      display: "flex",
      flexDirection: "column",
      transition: "width 0.25s ease",
      overflow: "hidden",
      boxShadow: "2px 0 12px rgba(0,0,0,0.04)",
    }}>
      <div style={{
        padding: "20px 14px 16px",
        display: "flex", alignItems: "center", gap: 10,
        borderBottom: `1px solid ${C.border}`,
        flexShrink: 0,
      }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10, flexShrink: 0,
          background: `linear-gradient(135deg,${C.green},${C.greenDark})`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 18,
        }}>⚖️</div>
        {sidebarOpen && (
          <div>
            <div style={{ fontWeight: 800, color: C.green, fontSize: 16, letterSpacing: -0.5, whiteSpace: "nowrap" }}>VakilAI.</div>
            <div style={{ fontSize: 10, color: C.textLight, whiteSpace: "nowrap" }}>Legal Assistant</div>
          </div>
        )}
      </div>

      <nav style={{ flex: 1, padding: "10px 8px", display: "flex", flexDirection: "column", gap: 2, overflowY: "auto" }}>
        {navItems.map((item) => {
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "10px 12px", borderRadius: 10,
                border: "none", cursor: "pointer",
                background: active ? C.greenLight : "transparent",
                color: active ? C.green : C.textMid,
                fontWeight: active ? 600 : 400,
                fontSize: 13,
                transition: "all 0.15s",
                textAlign: "left", width: "100%",
              }}>
              <span style={{ flexShrink: 0, color: active ? C.green : C.textLight, display: "flex" }}>
                {item.icon}
              </span>
              {sidebarOpen && <span style={{ whiteSpace: "nowrap", flex: 1 }}>{item.label}</span>}
              {sidebarOpen && active && <span style={{ color: C.green, display: "flex" }}>{Icons.chevron}</span>}
            </button>
          );
        })}
      </nav>

      {sidebarOpen && (
        <div style={{
          margin: "8px 10px 10px",
          padding: 12,
          background: C.greenLight,
          borderRadius: 12,
          border: `1px solid ${C.greenMid}`,
          flexShrink: 0,
        }}>
          <div style={{ fontSize: 16, marginBottom: 4 }}>❓</div>
          <div style={{ fontWeight: 600, fontSize: 12, color: C.text, marginBottom: 3 }}>Help Center</div>
          <div style={{ fontSize: 11, color: C.textMid, lineHeight: 1.5, marginBottom: 8 }}>Need support? We're here to help.</div>
          <button
            onClick={() => window.open("mailto:support@vakilai.in", "_blank")}
            style={{
              width: "100%", padding: "6px 0",
              background: C.white, border: `1px solid ${C.greenMid}`,
              borderRadius: 8, color: C.green,
              fontSize: 11, fontWeight: 600, cursor: "pointer",
            }}>
            Contact Support
          </button>
        </div>
      )}

      <button
        onClick={() => setSidebarOpen((o) => !o)}
        style={{
          margin: "0 8px 14px", padding: "8px 10px",
          border: `1px solid ${C.border}`, borderRadius: 8,
          background: "transparent", color: C.textLight,
          cursor: "pointer", fontSize: 11,
          display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
          flexShrink: 0,
        }}>
        {sidebarOpen ? "← Collapse" : "→"}
      </button>
    </div>
  );
}

function Layout({ children, screen, sidebarOpen, setSidebarOpen, onNavigate }) {
  return (
    <div style={{ display: "flex", height: "100vh", background: C.bg, overflow: "hidden" }}>
      <Sidebar
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        screen={screen}
        onNavigate={onNavigate}
      />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>
        {children}
      </div>
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function VakilAI() {
  const [screen,          setScreen]        = useState("home");
  const [language,        setLanguage]      = useState(LANGUAGES[1]);
  const [caseType,        setCaseType]      = useState("");
  const [brief,           setBrief]         = useState("");
  const [messages,        setMessages]      = useState([]);
  const [documents,       setDocuments]     = useState([]);
  const [input,           setInput]         = useState("");
  const [loading,         setLoading]       = useState(false);
  const [streaming,       setStreaming]      = useState(false);
  const [listening,       setListening]     = useState(false);
  const [speaking,        setSpeaking]      = useState(false);
  const [autoSpeak,       setAutoSpeak]     = useState(false);
  const [pendingDocs,     setPendingDocs]   = useState([]);
  const [processingFiles, setProcessingFiles] = useState([]);
  const [selectedModel,   setSelectedModel] = useState(MODELS[1].id); // Default to best model
  const [apiOk,           setApiOk]         = useState(null);
  const [sidebarOpen,     setSidebarOpen]   = useState(true);

  const chatEndRef    = useRef(null);
  const briefFileRef  = useRef(null);
  const chatFileRef   = useRef(null);
  const docsFileRef   = useRef(null);
  const textareaRef   = useRef(null);
  const recognitionRef = useRef(null);
  const abortRef      = useRef(null);
  const messagesRef   = useRef([]);
  const documentsRef  = useRef([]);
  const inputRef      = useRef("");

  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { documentsRef.current = documents; }, [documents]);
  useEffect(() => { inputRef.current = input; }, [input]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [input]);

  // Inject global styles
  useEffect(() => {
    const tag = document.createElement("style");
    tag.textContent = GLOBAL_STYLES;
    document.head.appendChild(tag);
    return () => document.head.removeChild(tag);
  }, []);

  // Verify API key
  useEffect(() => {
    if (!GROQ_API_KEY) { setApiOk(false); return; }
    fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
      signal: AbortSignal.timeout(8000),
    })
      .then((r) => setApiOk(r.ok))
      .catch(() => setApiOk(null));
  }, []);

  // ── Navigation ─────────────────────────────────────────────────────────────
  const handleNavigate = useCallback((id) => {
    if (id === "chat" && messagesRef.current.length === 0) {
      setScreen("brief");
    } else {
      setScreen(id);
    }
  }, []);

  // ── Speech recognition ─────────────────────────────────────────────────────
  const startListening = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { alert("Voice input requires Chrome browser."); return; }
    const rec = new SR();
    rec.lang = language.code;
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      setInput(e.results[0][0].transcript);
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  }, [language]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  // ── Core send message ──────────────────────────────────────────────────────
  const sendMessage = useCallback(async (textArg, docsOverride) => {
    const msgText = (typeof textArg === "string" ? textArg : inputRef.current).trim();
    const currentMsgs = messagesRef.current;
    const currentDocs = docsOverride !== undefined ? docsOverride : documentsRef.current;

    if (!msgText) return;

    setInput("");
    inputRef.current = "";

    const userMsg = { role: "user", content: msgText, timestamp: Date.now() };
    const newMsgs = [...currentMsgs, userMsg];
    setMessages(newMsgs);
    messagesRef.current = newMsgs;
    setLoading(true);

    const tsNow = Date.now();
    const streamingMsg = { role: "assistant", content: "", streaming: true, timestamp: tsNow };
    setMessages([...newMsgs, streamingMsg]);

    // Cancel any previous request
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    // Safety timeout — 60 seconds for large documents
    const timeoutId = setTimeout(() => abortRef.current?.abort(), 60000);

    try {
      let finalText = "";
      await streamGroq(
        newMsgs,
        selectedModel,
        currentDocs,
        (chunk) => {
          finalText = chunk;
          setLoading(false);
          setStreaming(true);
          setMessages([
            ...newMsgs,
            { role: "assistant", content: chunk, streaming: true, timestamp: tsNow },
          ]);
        },
        abortRef.current.signal
      );

      clearTimeout(timeoutId);

      const finalMsg = {
        role: "assistant",
        content: finalText,
        streaming: false,
        timestamp: tsNow,
        docs: currentDocs.length > 0 ? currentDocs.map((d) => ({ name: d.name })) : undefined,
      };
      const updated = [...newMsgs, finalMsg];
      setMessages(updated);
      messagesRef.current = updated;
      setApiOk(true);

      if (autoSpeak) {
        setSpeaking(true);
        speakText(finalText, language.code, () => setSpeaking(false));
      }
    } catch (err) {
      clearTimeout(timeoutId);

      if (err.name === "AbortError") {
        setMessages((prev) =>
          prev.map((m, i) =>
            i === prev.length - 1 ? { ...m, streaming: false, content: m.content + "\n\n[Generation stopped]" } : m
          )
        );
      } else {
        let content;
        if (err.message === "INVALID_KEY") {
          content = "❌ Invalid Groq API Key.\n\nPlease check VITE_GROQ_API_KEY in your .env file and restart the dev server.";
        } else if (err.message === "RATE_LIMIT") {
          content = "⏳ Rate limit reached. Please wait a moment and try again.\n\nFree tier allows 14,400 requests/day.";
        } else if (err.message === "PAYLOAD_TOO_LARGE") {
          content = "⚠️ Document too large for AI to process. Please try with a smaller document or paste key sections as text.";
        } else {
          content = `❌ Error: ${err.message}\n\nPlease check your internet connection and try again.`;
        }

        const errMsgs = [...newMsgs, { role: "assistant", content, timestamp: Date.now() }];
        setMessages(errMsgs);
        messagesRef.current = errMsgs;
        setApiOk(false);
      }
    }

    setLoading(false);
    setStreaming(false);
  }, [selectedModel, autoSpeak, language]);

  // ── File upload with proper processing feedback ────────────────────────────
  const handleFiles = useCallback(async (files, forBrief = false) => {
    if (files.length === 0) return;

    // Show processing state
    setProcessingFiles(files.map((f) => f.name));

    const newDocs = [];
    for (const file of files) {
      const content = await readFileAsText(file);
      newDocs.push({
        name: file.name,
        content,
        size: file.size,
        type: file.type,
      });
    }

    setProcessingFiles([]);

    if (forBrief) {
      setPendingDocs((prev) => [...prev, ...newDocs]);
    } else {
      const merged = [...documentsRef.current, ...newDocs];
      documentsRef.current = merged;
      setDocuments(merged);

      // Build a proper summary request
      const docSummaries = newDocs
        .map((d) => {
          const preview = d.content.slice(0, 500);
          const hasContent = !d.content.includes("Could not extract") && !d.content.includes("manually");
          return `- ${d.name} (${Math.round(d.size / 1024)} KB) ${hasContent ? "✓ Text extracted" : "⚠️ Manual input needed"}`;
        })
        .join("\n");

      const analysisRequest =
        `I have uploaded the following document(s):\n${docSummaries}\n\n` +
        `Please:\n` +
        `1. Read the document content carefully\n` +
        `2. Summarize what the document says in 5-6 bullet points\n` +
        `3. Extract ALL key details: names, dates, amounts, parties, clauses\n` +
        `4. Identify any legal issues or rights violations\n` +
        `5. Give specific advice based ONLY on what is written in the document`;

      sendMessage(analysisRequest, merged);
    }
  }, [sendMessage]);

  const stopGeneration = useCallback(() => abortRef.current?.abort(), []);
  const stopSpeaking = useCallback(() => {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  const requestDraft = useCallback(
    (type) => sendMessage(
      `Please draft a professional ${type} for my case.\n\n` +
      `Requirements:\n` +
      `- Use proper Indian legal format\n` +
      `- Cite relevant acts and sections\n` +
      `- Include [BLANK] placeholders for specific details\n` +
      `- Follow standard court/authority format\n` +
      `- Make it ready to use with minimal editing`
    ),
    [sendMessage]
  );

  const startSession = useCallback(() => {
    const allDocs = [...pendingDocs];
    setDocuments(allDocs);
    documentsRef.current = allDocs;
    setMessages([]);
    messagesRef.current = [];
    setScreen("chat");

    const initMsg =
      (caseType ? `My case type is: ${caseType}.\n\n` : "") +
      (brief.trim()
        ? `Here is my situation:\n${brief.trim()}`
        : "Please greet me and ask how you can help with my legal matter.");

    const docNote =
      allDocs.length > 0
        ? `\n\nI have also uploaded ${allDocs.length} document(s) for your review.`
        : "";

    setTimeout(() => sendMessage(initMsg + docNote, allDocs), 0);
  }, [pendingDocs, caseType, brief, sendMessage]);

  const homeRequestDraft = useCallback(
    (label) => {
      setScreen("chat");
      setTimeout(() => requestDraft(label), 0);
    },
    [requestDraft]
  );

  const layoutProps = {
    screen,
    sidebarOpen,
    setSidebarOpen,
    onNavigate: handleNavigate,
  };

  // ─── HOME SCREEN ───────────────────────────────────────────────────────────
  if (screen === "home") return (
    <Layout {...layoutProps}>
      <div style={{
        padding: "14px 24px",
        borderBottom: `1px solid ${C.border}`,
        background: C.white,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        flexShrink: 0,
      }}>
        <div>
          <div style={{ fontSize: 19, fontWeight: 700, color: C.text }}>Welcome to VakilAI.</div>
          <div style={{ fontSize: 12, color: C.textLight }}>Your AI Legal Advocate — Namaste! 🙏</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 6,
            background: C.greenLight, borderRadius: 20,
            padding: "5px 12px", fontSize: 12,
            color: C.green, fontWeight: 600,
          }}>
            <span style={{
              width: 7, height: 7, borderRadius: "50%",
              display: "inline-block",
              background: apiOk === true ? "#22C55E" : apiOk === false ? "#ef4444" : "#f59e0b",
            }} />
            {apiOk === true ? "Groq Connected" : apiOk === false ? "API Key Issue" : "Connecting..."}
          </div>
          <div style={{
            width: 34, height: 34, borderRadius: "50%",
            background: `linear-gradient(135deg,${C.green},${C.greenDark})`,
            display: "flex", alignItems: "center", justifyContent: "center",
            color: "#fff", fontSize: 14, fontWeight: 700,
          }}>A</div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: 24 }}>
        {/* Hero */}
        <div style={{
          borderRadius: 16, padding: "26px 28px", marginBottom: 20,
          background: `linear-gradient(135deg,${C.greenDark} 0%,${C.green} 100%)`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          boxShadow: C.shadowMd, position: "relative", overflow: "hidden",
        }}>
          <div style={{ position: "absolute", right: -20, top: -20, width: 160, height: 160, borderRadius: "50%", background: "rgba(255,255,255,0.06)", pointerEvents: "none" }} />
          <div style={{ zIndex: 1 }}>
            <div style={{ fontSize: 21, fontWeight: 800, color: "#fff", marginBottom: 6 }}>Get Expert Legal Advice Instantly</div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", marginBottom: 18 }}>Indian law expert • 10 languages • Document analysis</div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setScreen("brief")} style={{ padding: "10px 20px", background: "#fff", border: "none", borderRadius: 8, color: C.greenDark, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                Start Consultation
              </button>
              <button onClick={() => handleNavigate("chat")} style={{ padding: "10px 20px", background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", borderRadius: 8, color: "#fff", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                Open Chat
              </button>
            </div>
          </div>
          <div style={{ fontSize: 60, zIndex: 1, userSelect: "none" }}>⚖️</div>
        </div>

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 20 }}>
          {[
            { label: "Acts & Sections", value: "500+", icon: "📜", sub: "IPC, CrPC, CPA, RTI..." },
            { label: "Languages",       value: "10",   icon: "🗣️", sub: "Hindi, Telugu, Tamil..." },
            { label: "Available 24/7",  value: "∞",    icon: "⚡", sub: "Instant AI responses"    },
          ].map((s) => (
            <div key={s.label} style={{ background: C.white, borderRadius: 14, padding: "16px 18px", boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 26, marginBottom: 6 }}>{s.icon}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: C.green, marginBottom: 2 }}>{s.value}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 2 }}>{s.label}</div>
              <div style={{ fontSize: 11, color: C.textLight }}>{s.sub}</div>
            </div>
          ))}
        </div>

        {/* Practice Areas */}
        <div style={{ background: C.white, borderRadius: 14, padding: "18px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}`, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: C.text }}>Practice Areas</div>
            <button onClick={() => setScreen("brief")} style={{ fontSize: 12, color: C.green, background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>
              Start Case →
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {CASE_TYPES.map((t) => (
              <button
                key={t}
                onClick={() => { setCaseType(t); setScreen("brief"); }}
                onMouseEnter={(e) => { e.currentTarget.style.background = C.greenLight; e.currentTarget.style.borderColor = C.greenMid; e.currentTarget.style.color = C.green; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = C.bg; e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.textMid; }}
                style={{ padding: "7px 14px", borderRadius: 20, border: `1px solid ${C.border}`, background: C.bg, color: C.textMid, fontSize: 12, cursor: "pointer", transition: "all 0.15s" }}>
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Drafts */}
        <div style={{ background: C.white, borderRadius: 14, padding: "18px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: C.text, marginBottom: 14 }}>Quick Drafts</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(155px,1fr))", gap: 10 }}>
            {[
              { label: "Legal Notice",     emoji: "📋" },
              { label: "RTI Application",  emoji: "📄" },
              { label: "Bail Application", emoji: "⚖️" },
              { label: "Rent Agreement",   emoji: "🏠" },
              { label: "FIR Complaint",    emoji: "🚔" },
              { label: "Consumer Forum",   emoji: "🛒" },
            ].map((d) => (
              <button
                key={d.label}
                onClick={() => homeRequestDraft(d.label)}
                onMouseEnter={(e) => { e.currentTarget.style.background = C.greenLight; e.currentTarget.style.borderColor = C.greenMid; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = C.bg; e.currentTarget.style.borderColor = C.border; }}
                style={{ padding: "13px 12px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.bg, color: C.text, fontSize: 13, cursor: "pointer", textAlign: "left", transition: "all 0.15s", display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 20 }}>{d.emoji}</span>
                <span style={{ fontWeight: 500, lineHeight: 1.3 }}>{d.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );

  // ─── BRIEF SCREEN ──────────────────────────────────────────────────────────
  if (screen === "brief") return (
    <Layout {...layoutProps}>
      <div style={{ padding: "14px 24px", borderBottom: `1px solid ${C.border}`, background: C.white, flexShrink: 0 }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: C.text }}>New Case</div>
        <div style={{ fontSize: 12, color: C.textLight }}>Tell us about your legal matter</div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: 24 }}>
        <div style={{ maxWidth: 620, margin: "0 auto" }}>

          {/* Case Type */}
          <div style={{ background: C.white, borderRadius: 14, padding: "18px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}`, marginBottom: 14 }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 12 }}>Type of Matter</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {CASE_TYPES.map((t) => (
                <button key={t} onClick={() => setCaseType(caseType === t ? "" : t)} style={{
                  padding: "7px 14px", borderRadius: 20, fontSize: 12, cursor: "pointer",
                  border: `1px solid ${caseType === t ? C.green : C.border}`,
                  background: caseType === t ? C.greenLight : C.bg,
                  color: caseType === t ? C.green : C.textMid,
                  fontWeight: caseType === t ? 600 : 400,
                  transition: "all 0.15s",
                }}>{t}</button>
              ))}
            </div>
          </div>

          {/* Situation */}
          <div style={{ background: C.white, borderRadius: 14, padding: "18px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}`, marginBottom: 14 }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 12 }}>Describe Your Situation</div>
            <textarea
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="Example: My landlord has not returned my ₹2 lakh security deposit for 3 months after I vacated the property. I have the rent agreement and payment receipts..."
              style={{
                width: "100%", minHeight: 120,
                background: C.bg, border: `1px solid ${C.border}`,
                borderRadius: 10, padding: 14,
                color: C.text, fontSize: 14, lineHeight: 1.6,
                resize: "vertical", outline: "none", boxSizing: "border-box",
                transition: "border-color 0.15s",
              }}
              onFocus={(e) => { e.target.style.borderColor = C.green; }}
              onBlur={(e) => { e.target.style.borderColor = C.border; }}
            />
          </div>

          {/* Documents */}
          <div style={{ background: C.white, borderRadius: 14, padding: "18px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}`, marginBottom: 14 }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 4 }}>
              Upload Documents <span style={{ color: C.textLight, fontWeight: 400, fontSize: 12 }}>(Optional)</span>
            </div>
            <div style={{ fontSize: 12, color: C.textLight, marginBottom: 12 }}>
              ✅ TXT files: Full text extracted &nbsp;|&nbsp; 📄 PDF: Text extracted automatically &nbsp;|&nbsp; 🖼️ Images: Manual paste needed
            </div>
            <div
              onClick={() => briefFileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); handleFiles([...e.dataTransfer.files], true); }}
              style={{
                border: `2px dashed ${C.greenMid}`,
                borderRadius: 12, padding: 24,
                textAlign: "center", cursor: "pointer",
                background: C.greenLight,
              }}>
              <div style={{ fontSize: 28, marginBottom: 6 }}>📎</div>
              <div style={{ color: C.textMid, fontSize: 13 }}>Drag & drop or click to upload</div>
              <div style={{ color: C.textLight, fontSize: 11, marginTop: 4 }}>PDF, TXT, DOC — Images supported with limitations</div>
            </div>
            <input
              ref={briefFileRef}
              type="file" multiple
              style={{ display: "none" }}
              onChange={(e) => { handleFiles([...e.target.files], true); e.target.value = ""; }}
              accept=".pdf,.txt,.jpg,.jpeg,.png,.doc,.docx"
            />
            {processingFiles.length > 0 && (
              <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#1565C0" }}>
                {Icons.spinner} Extracting text from {processingFiles.length} file(s)...
              </div>
            )}
            {pendingDocs.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                {pendingDocs.map((d, i) => (
                  <DocBadge
                    key={`pending-${i}`}
                    doc={d}
                    onRemove={() => setPendingDocs((p) => p.filter((_, j) => j !== i))}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Language */}
          <div style={{ background: C.white, borderRadius: 14, padding: "14px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}`, marginBottom: 20, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text }}>Preferred Language</div>
            <select
              value={language.code}
              onChange={(e) => setLanguage(LANGUAGES.find((l) => l.code === e.target.value))}
              style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 12px", color: C.text, fontSize: 13, cursor: "pointer", outline: "none" }}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label} — {l.name}</option>
              ))}
            </select>
          </div>

          <button
            onClick={startSession}
            style={{
              width: "100%", padding: "14px 0",
              background: `linear-gradient(135deg,${C.green},${C.greenDark})`,
              color: "#fff", border: "none", borderRadius: 12,
              fontSize: 15, cursor: "pointer", fontWeight: 700,
              boxShadow: "0 4px 16px rgba(91,154,111,0.35)",
              transition: "opacity 0.15s",
            }}
            onMouseEnter={(e) => e.currentTarget.style.opacity = "0.92"}
            onMouseLeave={(e) => e.currentTarget.style.opacity = "1"}>
            Start Legal Consultation →
          </button>
          <p style={{ textAlign: "center", fontSize: 12, color: C.textLight, marginTop: 10 }}>
            Or start without filling anything — just talk!
          </p>
        </div>
      </div>
    </Layout>
  );

  // ─── SETTINGS SCREEN ───────────────────────────────────────────────────────
  if (screen === "settings") return (
    <Layout {...layoutProps}>
      <div style={{ padding: "14px 24px", borderBottom: `1px solid ${C.border}`, background: C.white, flexShrink: 0 }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: C.text }}>Settings</div>
        <div style={{ fontSize: 12, color: C.textLight }}>Configure your VakilAI experience</div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 24 }}>
        <div style={{ maxWidth: 540, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>

          {/* Model Selection */}
          <div style={{ background: C.white, borderRadius: 14, padding: "18px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 4 }}>AI Model</div>
            <div style={{ fontSize: 12, color: C.textLight, marginBottom: 12 }}>
              Llama 3.3 70B recommended for best accuracy with documents
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {MODELS.map((m) => (
                <button key={m.id} onClick={() => setSelectedModel(m.id)} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  padding: "12px 16px", borderRadius: 10,
                  border: `1px solid ${selectedModel === m.id ? C.green : C.border}`,
                  background: selectedModel === m.id ? C.greenLight : C.bg,
                  cursor: "pointer", transition: "all 0.15s", textAlign: "left",
                }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: selectedModel === m.id ? C.green : C.text }}>{m.label}</div>
                    <div style={{ fontSize: 11, color: C.textLight, marginTop: 2 }}>{m.note}</div>
                  </div>
                  {selectedModel === m.id && <span style={{ color: C.green, fontWeight: 700, fontSize: 16 }}>✓</span>}
                </button>
              ))}
            </div>
          </div>

          {/* Language */}
          <div style={{ background: C.white, borderRadius: 14, padding: "18px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 12 }}>Response Language</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {LANGUAGES.map((l) => (
                <button key={l.code} onClick={() => setLanguage(l)} style={{
                  padding: "10px 12px", borderRadius: 10,
                  border: `1px solid ${language.code === l.code ? C.green : C.border}`,
                  background: language.code === l.code ? C.greenLight : C.bg,
                  color: language.code === l.code ? C.green : C.text,
                  fontWeight: language.code === l.code ? 600 : 400,
                  cursor: "pointer", fontSize: 13, textAlign: "left", transition: "all 0.15s",
                }}>
                  {l.label} <span style={{ color: C.textLight, fontWeight: 400, fontSize: 11 }}>— {l.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Auto-speak */}
          <div style={{ background: C.white, borderRadius: 14, padding: "14px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, color: C.text }}>Auto Speak Responses</div>
              <div style={{ fontSize: 12, color: C.textLight, marginTop: 2 }}>Reads AI replies aloud automatically</div>
            </div>
            <button onClick={() => setAutoSpeak((a) => !a)} style={{
              width: 46, height: 26, borderRadius: 13,
              border: "none", cursor: "pointer",
              background: autoSpeak ? C.green : C.border,
              position: "relative", transition: "background 0.2s", flexShrink: 0,
            }}>
              <span style={{
                position: "absolute", top: 3,
                left: autoSpeak ? 23 : 3,
                width: 20, height: 20, borderRadius: "50%",
                background: "#fff", transition: "left 0.2s", display: "block",
                boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
              }} />
            </button>
          </div>

          {/* API Status */}
          <div style={{ background: C.white, borderRadius: 14, padding: "14px 22px", boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 10 }}>API Status</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <span style={{
                width: 10, height: 10, borderRadius: "50%",
                display: "inline-block", flexShrink: 0,
                background: apiOk === true ? "#22C55E" : apiOk === false ? "#ef4444" : "#f59e0b",
              }} />
              <span style={{ color: C.textMid }}>
                {apiOk === true
                  ? "Groq API connected and working ✓"
                  : apiOk === false
                    ? "API key missing or invalid"
                    : "Checking connection..."}
              </span>
            </div>
            {!GROQ_API_KEY && (
              <div style={{ marginTop: 10, padding: 10, background: "#fef2f2", borderRadius: 8, fontSize: 12, color: "#dc2626", lineHeight: 1.6 }}>
                Add <code style={{ background: "#fee2e2", padding: "1px 4px", borderRadius: 4 }}>VITE_GROQ_API_KEY=gsk_xxx</code> to your{" "}
                <code style={{ background: "#fee2e2", padding: "1px 4px", borderRadius: 4 }}>.env</code> file in the project root, then restart the dev server.
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );

  // ─── DOCS SCREEN ───────────────────────────────────────────────────────────
  if (screen === "docs") return (
    <Layout {...layoutProps}>
      <div style={{ padding: "14px 24px", borderBottom: `1px solid ${C.border}`, background: C.white, display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: C.text }}>Documents</div>
          <div style={{ fontSize: 12, color: C.textLight }}>
            {documents.length} file{documents.length !== 1 ? "s" : ""} uploaded
          </div>
        </div>
        <button
          onClick={() => docsFileRef.current?.click()}
          style={{ padding: "8px 16px", background: `linear-gradient(135deg,${C.green},${C.greenDark})`, border: "none", borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
          + Upload
        </button>
      </div>

      <input
        ref={docsFileRef}
        type="file" multiple
        style={{ display: "none" }}
        onChange={(e) => { handleFiles([...e.target.files], false); e.target.value = ""; setScreen("chat"); }}
        accept=".pdf,.txt,.jpg,.jpeg,.png,.doc,.docx"
      />

      {processingFiles.length > 0 && <ProcessingBanner files={processingFiles} />}

      <div style={{ flex: 1, overflowY: "auto", padding: 24 }}>
        {documents.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 0", color: C.textLight }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📂</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: C.textMid, marginBottom: 6 }}>No documents yet</div>
            <div style={{ fontSize: 13 }}>Upload FIR, agreements, notices to analyze</div>
            <div style={{ fontSize: 12, color: C.textLight, marginTop: 8, maxWidth: 340, margin: "12px auto 0" }}>
              ✅ PDF text is extracted automatically &nbsp;|&nbsp; 📝 TXT files work best
            </div>
            <button
              onClick={() => docsFileRef.current?.click()}
              style={{ marginTop: 16, padding: "10px 20px", background: `linear-gradient(135deg,${C.green},${C.greenDark})`, border: "none", borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              Upload a Document
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 12 }}>
            {documents.map((d, i) => {
              const ext = d.name.split(".").pop().toLowerCase();
              const icon = ext === "pdf" ? "📄" : ["jpg", "jpeg", "png"].includes(ext) ? "🖼️" : "📝";
              const hasText = d.content && !d.content.includes("Could not extract") && !d.content.includes("manually");
              return (
                <div key={`doc-card-${i}`} style={{ background: C.white, borderRadius: 12, padding: 16, boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
                  <div style={{ fontSize: 30, marginBottom: 8 }}>{icon}</div>
                  <div style={{ fontWeight: 600, fontSize: 13, color: C.text, marginBottom: 4, wordBreak: "break-word", lineHeight: 1.4 }}>{d.name}</div>
                  <div style={{ fontSize: 11, color: C.textLight, marginBottom: 4 }}>{Math.round((d.size || 0) / 1024)} KB</div>
                  <div style={{ fontSize: 11, marginBottom: 12, color: hasText ? "#16A34A" : "#D97706" }}>
                    {hasText ? "✅ Text extracted" : "⚠️ Limited extraction"}
                  </div>
                  <button
                    onClick={() => {
                      const u = [...documents];
                      u.splice(i, 1);
                      setDocuments(u);
                      documentsRef.current = u;
                    }}
                    style={{ width: "100%", padding: "6px 0", border: "1px solid #fca5a5", borderRadius: 8, background: "#fef2f2", color: "#dc2626", fontSize: 12, cursor: "pointer" }}>
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );

  // ─── CHAT SCREEN ───────────────────────────────────────────────────────────
  return (
    <Layout {...layoutProps}>
      {/* Top bar */}
      <div style={{ padding: "10px 18px", borderBottom: `1px solid ${C.border}`, background: C.white, display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: `linear-gradient(135deg,${C.green},${C.greenDark})`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, position: "relative", flexShrink: 0 }}>
            ⚖️
            <span style={{ position: "absolute", bottom: -1, right: -1, width: 10, height: 10, borderRadius: "50%", background: apiOk === true ? "#22C55E" : apiOk === false ? "#ef4444" : "#f59e0b", border: "2px solid #fff" }} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: C.text }}>Adv. Ravi Shankar</div>
            <div style={{ fontSize: 11, color: streaming || loading ? C.green : C.textLight }}>
              {speaking ? "🔊 Speaking..." : streaming ? "✍️ Typing..." : loading ? "💭 Thinking..." : "⚡ Online • Ready to help"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "5px 8px", color: C.textMid, fontSize: 11, cursor: "pointer", outline: "none" }}>
            {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <select value={language.code} onChange={(e) => setLanguage(LANGUAGES.find((l) => l.code === e.target.value))} style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "5px 8px", color: C.textMid, fontSize: 11, cursor: "pointer", outline: "none" }}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          <button onClick={() => setAutoSpeak((a) => !a)} style={{ padding: "5px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: autoSpeak ? C.greenLight : C.bg, color: autoSpeak ? C.green : C.textLight, cursor: "pointer", fontSize: 13 }}>
            {autoSpeak ? "🔊" : "🔇"}
          </button>
        </div>
      </div>

      {/* Documents strip */}
      {documents.length > 0 && (
        <div style={{ padding: "8px 16px", borderBottom: `1px solid ${C.border}`, display: "flex", gap: 8, overflowX: "auto", flexShrink: 0, background: "#fafcfb" }}>
          {documents.map((d, i) => (
            <DocBadge
              key={`strip-${i}`}
              doc={d}
              onRemove={() => {
                const u = [...documents];
                u.splice(i, 1);
                setDocuments(u);
                documentsRef.current = u;
              }}
            />
          ))}
        </div>
      )}

      {/* Processing banner */}
      {processingFiles.length > 0 && <ProcessingBanner files={processingFiles} />}

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 18px 8px", background: C.bg }}>
        {messages.length === 0 && (
          <div style={{ textAlign: "center", padding: "40px 20px" }}>
            <div style={{ fontSize: 48, marginBottom: 12, userSelect: "none" }}>⚖️</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 6 }}>How can I help you today?</div>
            <div style={{ fontSize: 13, color: C.textLight, marginBottom: 22 }}>Ask me anything about Indian law</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
              {[
                "My landlord won't return deposit",
                "How to file consumer complaint",
                "I got a cheque bounce notice",
                "How to file RTI application",
              ].map((q) => (
                <button key={q} onClick={() => sendMessage(q)} style={{ padding: "8px 16px", borderRadius: 20, border: `1px solid ${C.border}`, background: C.white, color: C.textMid, fontSize: 12, cursor: "pointer" }}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <ChatBubble key={`${m.timestamp}-${i}`} msg={m} />
        ))}
        <div ref={chatEndRef} />
      </div>

      {/* Quick chips */}
      <div style={{ padding: "8px 16px", display: "flex", gap: 6, overflowX: "auto", flexShrink: 0, background: C.white, borderTop: `1px solid ${C.border}` }}>
        {[
          { label: "📋 Legal Notice",     action: () => requestDraft("Legal Notice")                                  },
          { label: "🏛️ File a Case",      action: () => sendMessage("How do I file a case in India? Step by step.")  },
          { label: "💰 Free Legal Aid",   action: () => sendMessage("Tell me about free legal aid options in India.") },
          { label: "📝 FIR Complaint",    action: () => requestDraft("FIR Complaint")                                 },
          { label: "🔍 My Rights",        action: () => sendMessage("What are my fundamental rights under Indian Constitution?") },
          { label: "📄 RTI",              action: () => requestDraft("RTI Application")                               },
          { label: "⚖️ Bail Application", action: () => requestDraft("Bail Application")                              },
          { label: "🏠 Rent Agreement",   action: () => requestDraft("Rental Agreement")                              },
        ].map(({ label, action }) => (
          <button
            key={label}
            onClick={action}
            disabled={loading || streaming}
            style={{
              whiteSpace: "nowrap", padding: "5px 12px",
              background: C.bg, border: `1px solid ${C.border}`,
              borderRadius: 20, color: C.textMid,
              cursor: loading || streaming ? "default" : "pointer",
              fontSize: 11, flexShrink: 0,
              opacity: loading || streaming ? 0.5 : 1,
              transition: "opacity 0.2s",
            }}>
            {label}
          </button>
        ))}
      </div>

      {/* Input area */}
      <div style={{ padding: "10px 16px 16px", background: C.white, borderTop: `1px solid ${C.border}`, flexShrink: 0 }}>
        {(streaming || speaking) && (
          <div style={{ display: "flex", justifyContent: "center", gap: 10, marginBottom: 8 }}>
            {streaming && (
              <button onClick={stopGeneration} style={{ padding: "4px 16px", borderRadius: 20, border: `1px solid ${C.border}`, background: C.bg, color: C.textMid, fontSize: 11, cursor: "pointer" }}>
                ⏹ Stop Generating
              </button>
            )}
            {speaking && (
              <button onClick={stopSpeaking} style={{ padding: "4px 16px", borderRadius: 20, border: `1px solid ${C.border}`, background: C.bg, color: C.textMid, fontSize: 11, cursor: "pointer" }}>
                ⏹ Stop Speaking
              </button>
            )}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", background: C.bg, borderRadius: 14, padding: "8px 8px 8px 12px", border: `1px solid ${C.border}` }}>
          <button
            onClick={() => chatFileRef.current?.click()}
            style={{ width: 34, height: 34, borderRadius: 8, border: "none", background: "transparent", color: C.textLight, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            {Icons.attach}
          </button>
          <input
            ref={chatFileRef}
            type="file" multiple
            style={{ display: "none" }}
            onChange={(e) => { handleFiles([...e.target.files], false); e.target.value = ""; }}
            accept=".pdf,.txt,.jpg,.jpeg,.png,.doc,.docx"
          />

          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                const v = inputRef.current;
                if (v.trim() && !loading && !streaming) sendMessage(v);
              }
            }}
            placeholder={
              listening
                ? "🎙️ Listening..."
                : processingFiles.length > 0
                  ? "⏳ Processing documents..."
                  : "Type your legal question... (Enter to send)"
            }
            disabled={streaming || processingFiles.length > 0}
            style={{
              flex: 1, background: "transparent", border: "none", outline: "none",
              color: C.text, fontSize: 14, resize: "none",
              lineHeight: 1.5, height: 34, maxHeight: 120, paddingTop: 6,
            }}
          />

          <button
            onMouseDown={startListening}
            onMouseUp={() => {
              if (listening) {
                stopListening();
                setTimeout(() => {
                  const v = inputRef.current;
                  if (v.trim()) sendMessage(v);
                }, 350);
              }
            }}
            onTouchStart={startListening}
            onTouchEnd={() => {
              stopListening();
              setTimeout(() => {
                const v = inputRef.current;
                if (v.trim()) sendMessage(v);
              }, 350);
            }}
            style={{
              width: 34, height: 34, borderRadius: 8, border: "none",
              background: listening ? C.green : "transparent",
              color: listening ? "#fff" : C.textLight,
              cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0, transition: "all 0.15s",
            }}>
            {Icons.mic}
          </button>

          <button
            onClick={() => {
              const v = inputRef.current;
              if (v.trim() && !loading && !streaming) sendMessage(v);
            }}
            disabled={!input.trim() || loading || streaming}
            style={{
              width: 36, height: 36, borderRadius: 10, border: "none",
              background: input.trim() && !loading && !streaming
                ? `linear-gradient(135deg,${C.green},${C.greenDark})`
                : "#e5e7eb",
              color: input.trim() && !loading && !streaming ? "#fff" : "#9ca3af",
              cursor: input.trim() && !loading && !streaming ? "pointer" : "default",
              display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0, transition: "all 0.15s",
            }}>
            {Icons.send}
          </button>
        </div>

        <div style={{ textAlign: "center", fontSize: 10, color: C.textLight, marginTop: 8 }}>
          Powered by Groq • For general guidance only • Consult a qualified lawyer for legal advice
        </div>
      </div>
    </Layout>
  );
}