import { getDatabase } from './store.js';

const SECRET_PATTERNS = [
  /\bsk-[a-z0-9_-]+/i,
  /\bghp_[a-z0-9_]+/i,
  /\bpassword\s*[:=]/i,
  /\b(?:api[_-]?key|access[_-]?token|secret)\s*[:=]/i,
];
const tokens = (text) => new Set(String(text ?? '').toLowerCase().match(/[a-z0-9]+/g) || []);
const isExpired = (fact, now = Date.now()) => fact.ttl != null && Date.parse(fact.updatedAt) + Number(fact.ttl) <= now;
const validateText = (value) => {
  const text = String(value ?? '').trim();
  if (!text) throw new Error('Memory value cannot be empty.');
  if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) throw new Error('Secret-looking values cannot be stored in memory.');
  return text;
};

export function rememberFact(key, value, { source = 'user', confidence = 1, ttl = null, db = getDatabase() } = {}) {
  const cleanKey = validateText(key);
  const cleanValue = validateText(value);
  const score = Math.max(0, Math.min(1, Number(confidence)));
  if (!Number.isFinite(score)) throw new Error('Confidence must be a number between 0 and 1.');
  const ttlMs = ttl == null ? null : Number(ttl);
  if (ttlMs !== null && (!Number.isFinite(ttlMs) || ttlMs < 0)) throw new Error('TTL must be a non-negative duration in milliseconds.');
  const updatedAt = new Date().toISOString();
  db.prepare(`INSERT INTO facts (key, value, source, confidence, updatedAt, ttl)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, source=excluded.source,
      confidence=excluded.confidence, updatedAt=excluded.updatedAt, ttl=excluded.ttl`)
    .run(cleanKey, cleanValue, String(source), score, updatedAt, ttlMs);
  return { id: Number(db.prepare('SELECT id FROM facts WHERE key = ?').get(cleanKey).id), key: cleanKey, value: cleanValue, source: String(source), confidence: score, updatedAt, ttl: ttlMs };
}

export function getFact(key, { db = getDatabase(), now = Date.now() } = {}) {
  const fact = db.prepare('SELECT id, key, value, source, confidence, updatedAt, ttl FROM facts WHERE key = ?').get(String(key));
  return !fact || isExpired(fact, now) ? null : fact;
}

export function forgetFact(key, db = getDatabase()) {
  return db.prepare('DELETE FROM facts WHERE key = ?').run(String(key)).changes > 0;
}

export function searchFacts(query, topK = 5, db = getDatabase(), now = Date.now()) {
  if (typeof topK === 'object' && topK !== null) {
    db = topK.db || db; now = topK.now ?? now; topK = topK.limit ?? topK.topK ?? 5;
  }
  const queryTokens = tokens(query);
  return db.prepare('SELECT id, key, value, source, confidence, updatedAt, ttl FROM facts').all()
    .filter((fact) => !isExpired(fact, now))
    .map((fact) => {
      const searchable = new Set([...tokens(fact.key), ...tokens(fact.value)]);
      const overlap = queryTokens.size ? [...queryTokens].filter((word) => searchable.has(word)).length / queryTokens.size : 0;
      const ageDays = Math.max(0, (now - Date.parse(fact.updatedAt)) / 86_400_000);
      const recency = 1 / (1 + ageDays / 30);
      return { ...fact, score: overlap * 4 + recency + Number(fact.confidence || 0) };
    })
    .sort((a, b) => b.score - a.score || Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, Math.max(0, Number(topK) || 0));
}

export { validateText as validateMemoryText };
