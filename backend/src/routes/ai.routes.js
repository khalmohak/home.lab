import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { aiController } from '../controllers/ai.controller.js';

const router = Router();

// Legacy single-shot chat (no tools, no persistence).
router.get('/status', asyncHandler(aiController.status));
router.post('/chat',  asyncHandler(aiController.chat));

// Conversations — Neo4j metadata + LangGraph-backed message history.
router.get   ('/conversations',          asyncHandler(aiController.listConversations));
router.post  ('/conversations',          asyncHandler(aiController.createConversation));
router.get   ('/conversations/:id',      asyncHandler(aiController.getConversation));
router.patch ('/conversations/:id',      asyncHandler(aiController.updateConversation));
router.delete('/conversations/:id',      asyncHandler(aiController.deleteConversation));
router.post  ('/conversations/:id/turn',        asyncHandler(aiController.turn));
router.get   ('/conversations/:id/turn/stream', asyncHandler(aiController.turnStream));
router.post  ('/conversations/:id/turn/resume', asyncHandler(aiController.turnResume));

// Agent memories.
router.get   ('/memories',     asyncHandler(aiController.listMemories));
router.post  ('/memories',     asyncHandler(aiController.createMemory));
router.get   ('/memories/:id', asyncHandler(aiController.getMemory));
router.patch ('/memories/:id', asyncHandler(aiController.updateMemory));
router.delete('/memories/:id', asyncHandler(aiController.deleteMemory));

// Tool-error journal. Errors are recorded automatically every time a tool
// fails; pitfalls flow into the model's next-turn tool descriptions. These
// endpoints let the UI inspect/edit/mute them.
router.get   ('/tool-errors',     asyncHandler(aiController.listToolErrors));
router.delete('/tool-errors',     asyncHandler(aiController.clearToolErrors));
router.patch ('/tool-errors/:id', asyncHandler(aiController.updateToolError));
router.delete('/tool-errors/:id', asyncHandler(aiController.deleteToolError));

export default router;
