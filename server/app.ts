import express from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminDatabase,
  AdminRole,
  AdminTeacher,
  BattleDebuffType,
  BattleRoomState,
  ClassBattleConfig,
  ClassTaskConfig,
  IC3Level,
  IC3ModuleRecord,
  KnowledgeCategoryRecord,
  KnowledgePart,
  Question,
  QuestionSet,
  School,
  SchoolClass,
  StudentProfile,
  StudentRank,
  TeacherAccountStatus,
} from '../src/types/ic3.js';
import {
  areAllBattleParticipantsFinished,
  buildBattleSubmissionId,
  buildBattleSubmissionRecordsForRoom,
  buildEarlyBattleSubmissionRecord,
  calculateIC3Score,
  canDeleteOrDemoteMaster,
  computeBattleBreakRewardState,
  computeBreakUnlockState,
  findBlockingLobbyBattleRoom,
  findEarlyAwardEligibleParticipants,
  findExpiredBattleRoomIds,
  findInactiveTaskPartError,
  findPlayingExpiredBattleRoomIds,
  formatBattleTimeLimitMinutes,
  generateNextStudentCode,
  getBattleMatchRound,
  getBattleSubmissionSnapshot,
  getDefaultInstructionForQuestionType,
  getDefaultLevelsForClassGrade,
  getNextBattleMatchRoundOnReset,
  getNextTopicOrder,
  isSafeRemoteSupabaseUrl,
  isStudentBreakUnlocked,
  isValidStudentRankInput,
  joinStudentFullName,
  mergeBattleConfigPreservingMatchRound,
  mergeQuestionBankImport,
  mergeRemoteTeachersWithLocal,
  normalizeAdminRole,
  normalizeClassPrimaryLevels,
  normalizeSchoolClassGrade,
  normalizeStudentDeleteIds,
  normalizeStudentRank,
  normalizeSubmissionDeleteIds,
  normalizeTeacherStatus,
  normalizeVietnamesePassword,
  rankBattleParticipants,
  removeStudentsAndRelatedRecords,
  removeSubmissionsByIds,
  resolveBreakStateAtTime,
  resolveClassPrimaryLevels,
  resolveQuestionAiProvider,
  resolveStudentNameParts,
  resolveUpdatedQuestionTips,
  sanitizeExplanationContent,
  sanitizePromptContent,
  selectStudentsForBreakReset,
  extractPromptPlainText,
} from '../src/utils/ic3Rules.js';
import {
  GeminiQuestionParseError,
  parseQuestionFromImageWithGemini,
  type ParseQuestionImageInput,
  type ParseQuestionImageResult,
} from './geminiQuestionParser.js';
import {
  createHashedSeedDatabase,
  getLocalDb,
  sanitizeTeachers,
  saveLocalDb,
} from './localStore.js';
import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  hashTeacherPassword,
  isSameOriginHeaderMatch,
  makeId,
  parseCookies,
  revokedTokens,
  signSessionToken,
  verifySessionPayload,
  verifySessionToken,
  verifyTeacherPassword,
} from './security.js';
import {
  SupabaseStoreError,
  type SupabaseSyncStatus,
  batchCreateClassesOnSupabase,
  batchDeleteQuestionsOnSupabaseServer,
  batchDeleteStudentsOnSupabase,
  batchDeleteSubmissionsOnSupabase,
  batchCreateStudentsOnSupabase,
  batchUpdatePartsReadinessOnSupabase,
  cleanupExpiredBattleRoomsOnSupabase,
  createBattleRoomOnSupabase,
  createCategoryOnSupabase,
  createClassOnSupabase,
  createModuleOnSupabase,
  createPartOnSupabase,
  createQuestionOnSupabase,
  createQuestionSetOnSupabase,
  createSchoolOnSupabase,
  createStudentOnSupabase,
  createSubmissionOnSupabase,
  deleteCategoryOnSupabase,
  deleteBattleRoomOnSupabase,
  deleteClassOnSupabase,
  deleteHotspotImagesOnSupabaseServer,
  deleteModuleOnSupabase,
  deletePartOnSupabase,
  deleteQuestionOnSupabaseServer,
  deleteQuestionSetOnSupabaseServer,
  deleteSchoolOnSupabase,
  deleteStudentOnSupabase,
  deleteSubmissionOnSupabase,
  deleteTeacherOnSupabaseServer,
  evaluateBattleRoomProgressOnSupabase,
  fetchAdminDatabaseFromSupabase,
  fetchLiveActivityFromSupabase,
  fetchSupabaseSampleQuestionsOnServer,
  syncClassStudentRanksOnSupabase,
  findAdminTeacherInSupabaseByEmail,
  finishBattleRoomOnSupabase,
  getTeacherFromSupabaseById,
  importQuestionBankToSupabase,
  joinBattleRoomOnSupabase,
  listTeachersFromSupabase,
  reorderQuestionsOnSupabaseServer,
  resetBattleRoomOnSupabase,
  removeBattleParticipantFromLobbyOnSupabase,
  resetClassBreakTimesOnSupabase,
  resetClassPasswordsOnSupabase,
  resetStudentPasswordOnSupabase,
  saveBattleConfigOnSupabase,
  saveClassTaskConfigOnSupabase,
  seedDatabaseToSupabase,
  simulateBattleStepOnSupabase,
  startBattleRoomOnSupabase,
  syncTeachersToSupabaseServer,
  testSupabaseConnectionOnServer,
  updateCategoryOnSupabase,
  updateClassOnSupabase,
  updateModuleOnSupabase,
  updatePartOnSupabase,
  updateQuestionOnSupabase,
  updateQuestionSetOnSupabase,
  updateSchoolOnSupabase,
  updateStudentOnSupabase,
  uploadHotspotImageOnSupabaseServer,
  upsertSingleTeacherOnSupabaseServer,
} from './supabaseStore.js';

function getEarlyAwardedStudentIdsLocal(
  db: AdminDatabase,
  room: BattleRoomState
): Set<string> {
  const awarded = new Set<string>();
  const matchRound = getBattleMatchRound(room.configSnapshot);
  for (const p of room.participants) {
    const subId = buildBattleSubmissionId(room.id, p.studentId, matchRound);
    const existing = db.submissions.find((s) => s.id === subId);
    if (!existing) continue;
    const snap = getBattleSubmissionSnapshot(existing);
    if (snap && (snap.earlyAwarded === true || snap.rewardedBreakMinutes > 0)) {
      awarded.add(p.studentId);
    }
  }
  return awarded;
}

function grantEarlyBattleRewardsLocal(
  db: AdminDatabase,
  room: BattleRoomState,
  nowMs: number = Date.now()
): string[] {
  if (room.status !== 'playing' || room.participants.length === 0) return [];
  const alreadyAwardedIds = getEarlyAwardedStudentIdsLocal(db, room);
  const eligible = findEarlyAwardEligibleParticipants(room, alreadyAwardedIds);
  if (eligible.length === 0) return [];

  const schoolId = db.classes.find((c) => c.id === room.classId)?.schoolId ?? '';
  if (!schoolId) return [];

  const nowIso = new Date(nowMs).toISOString();
  const awardedIds: string[] = [];

  for (const item of eligible) {
    const rec = buildEarlyBattleSubmissionRecord({
      room,
      participant: item.participant,
      schoolId,
      rank: item.rank,
      completedAt: nowIso,
    });
    const existingIdx = db.submissions.findIndex((s) => s.id === rec.id);
    if (existingIdx >= 0) {
      db.submissions[existingIdx] = rec;
    } else {
      db.submissions.push(rec);
    }

    const breakMinutes = Math.max(
      0,
      Math.round(room.configSnapshot.breakRewardMinutes || 0)
    );
    if (breakMinutes > 0) {
      const brIdx = db.breakStates.findIndex(
        (b) => b.studentId === item.participant.studentId
      );
      const nextBreak = computeBattleBreakRewardState(
        brIdx >= 0 ? db.breakStates[brIdx] : undefined,
        item.participant.studentId,
        breakMinutes,
        nowMs
      );
      if (brIdx >= 0) {
        db.breakStates[brIdx] = nextBreak;
      } else {
        db.breakStates.push(nextBreak);
      }
    }

    room.events.unshift({
      id: makeId('ev'),
      roomId: room.id,
      type: 'finish',
      message: `${item.participant.studentName} hoàn thành đạt điểm tối đa (${rec.score} điểm · chắc chắn Top ${item.rank}/${room.configSnapshot.topRewardCount}) — đã tự động cộng +${breakMinutes} phút giải lao!`,
      actorStudentId: item.participant.studentId,
      actorStudentName: item.participant.studentName,
      createdAt: nowIso,
    });
    awardedIds.push(item.participant.studentId);
  }
  room.events = room.events.slice(0, 40);
  return awardedIds;
}

function evaluateBattleRoomProgressLocal(
  db: AdminDatabase,
  room: BattleRoomState,
  nowMs: number = Date.now()
): {
  room: BattleRoomState;
  didAutoFinish: boolean;
  earlyAwardedStudentIds: string[];
} {
  if (room.status !== 'playing') {
    return { room, didAutoFinish: false, earlyAwardedStudentIds: [] };
  }
  if (areAllBattleParticipantsFinished(room.participants)) {
    const res = finishBattleRoomLocal(db, room, {
      allCompleted: true,
      nowMs,
    });
    return {
      room: res.room,
      didAutoFinish: res.didFinish,
      earlyAwardedStudentIds: [],
    };
  }
  const earlyAwardedStudentIds = grantEarlyBattleRewardsLocal(db, room, nowMs);
  return {
    room,
    didAutoFinish: false,
    earlyAwardedStudentIds,
  };
}

function upsertBattleRoomSubmissionsLocal(
  db: AdminDatabase,
  room: BattleRoomState,
  completedAt?: string,
  earlyAwardedStudentIds?: ReadonlySet<string>
): number {
  if (!room.participants || room.participants.length === 0) return 0;
  const schoolId = db.classes.find((c) => c.id === room.classId)?.schoolId ?? '';
  if (!schoolId) return 0;
  const records = buildBattleSubmissionRecordsForRoom({
    room,
    schoolId,
    completedAt,
    earlyAwardedStudentIds,
  });
  if (records.length === 0) return 0;

  for (const rec of records) {
    const idx = db.submissions.findIndex((s) => s.id === rec.id);
    if (idx >= 0) {
      db.submissions[idx] = rec;
    } else {
      db.submissions.push(rec);
    }
  }
  return records.length;
}

function finishBattleRoomLocal(
  db: ReturnType<typeof getLocalDb>,
  room: ReturnType<typeof getLocalDb>['battleRooms'][number],
  options?: { autoExpired?: boolean; allCompleted?: boolean; nowMs?: number }
): { room: ReturnType<typeof getLocalDb>['battleRooms'][number]; didFinish: boolean } {
  if (room.status === 'finished') {
    return { room, didFinish: false };
  }
  const rewardNowMs = options?.nowMs ?? Date.now();
  const now = new Date(rewardNowMs).toISOString();
  const totalQuestions = Math.max(1, room.questionIds.length);
  for (const p of room.participants) {
    p.finished = true;
    p.finishedAt = p.finishedAt || now;
    p.activeDebuffs = [];
  }
  const alreadyAwardedIds = getEarlyAwardedStudentIdsLocal(db, room);
  room.status = 'finished';
  room.finishedAt = now;
  room.rankedResults = rankBattleParticipants(
    room.participants,
    totalQuestions,
    room.configSnapshot.topRewardCount,
    room.configSnapshot.breakRewardMinutes
  );

  for (const r of room.rankedResults) {
    if (r.rewardedBreakMinutes > 0 && !alreadyAwardedIds.has(r.studentId)) {
      const existingIdx = db.breakStates.findIndex(
        (b) => b.studentId === r.studentId
      );
      const nextBreak = computeBattleBreakRewardState(
        existingIdx >= 0 ? db.breakStates[existingIdx] : undefined,
        r.studentId,
        r.rewardedBreakMinutes,
        rewardNowMs
      );
      if (existingIdx >= 0) {
        db.breakStates[existingIdx] = nextBreak;
      } else {
        db.breakStates.push(nextBreak);
      }
    }
  }

  upsertBattleRoomSubmissionsLocal(db, room, now, alreadyAwardedIds);

  const topWinner = room.rankedResults[0];
  const finishMessage = options?.allCompleted
    ? `Tất cả học sinh đã hoàn thành!${topWinner ? ` Hạng 1: ${topWinner.studentName} (${topWinner.score} điểm).` : ''} Đã lưu kết quả vào Lịch sử Nộp bài và trao thưởng Top ${room.configSnapshot.topRewardCount} (+${room.configSnapshot.breakRewardMinutes} phút giải lao).`
    : options?.autoExpired
      ? `Hết giờ thi đấu. Hệ thống đã tự động kết thúc, lưu kết quả vào Lịch sử Nộp bài và trao thưởng Top ${room.configSnapshot.topRewardCount} (+${room.configSnapshot.breakRewardMinutes} phút giải lao).`
      : `Giáo viên đã kết thúc trận đấu. Đã lưu kết quả vào Lịch sử Nộp bài và trao thưởng Top ${room.configSnapshot.topRewardCount} (+${room.configSnapshot.breakRewardMinutes} phút giải lao).`;

  room.events.unshift({
    id: makeId('ev'),
    roomId: room.id,
    type: 'finish',
    message: finishMessage,
    createdAt: now,
  });

  return { room, didFinish: true };
}

export function cleanupExpiredBattleRoomsLocal(
  nowMs: number = Date.now(),
  options?: {
    lobbyIdleMs?: number;
    finishedGraceMs?: number;
  }
): {
  deletedIds: string[];
  deletedCount: number;
  autoFinishedIds: string[];
  autoFinishedCount: number;
  savedSubmissionsCount: number;
} {
  const db = getLocalDb();
  const autoFinishedIds: string[] = [];
  let savedSubmissionsCount = 0;

  // 1) Auto-finish expired playing rooms & evaluate active playing rooms (early Top X rewards / all finished)
  const playingExpiredIds = findPlayingExpiredBattleRoomIds(db.battleRooms, nowMs);
  const playingExpiredSet = new Set(playingExpiredIds);
  for (const roomId of playingExpiredIds) {
    const room = db.battleRooms.find((r) => r.id === roomId);
    if (!room) continue;
    const result = finishBattleRoomLocal(db, room, {
      autoExpired: true,
      nowMs,
    });
    if (result.didFinish) {
      autoFinishedIds.push(room.id);
      savedSubmissionsCount += room.participants.length;
    }
  }
  for (const room of db.battleRooms) {
    if (room.status !== 'playing' || playingExpiredSet.has(room.id)) continue;
    const evalRes = evaluateBattleRoomProgressLocal(db, room, nowMs);
    if (evalRes.didAutoFinish) {
      autoFinishedIds.push(room.id);
      savedSubmissionsCount += room.participants.length;
    } else if (evalRes.earlyAwardedStudentIds.length > 0) {
      savedSubmissionsCount += evalRes.earlyAwardedStudentIds.length;
    }
  }

  // 2) Delete only stale lobby rooms & finished rooms past their 1-day grace period
  const deletedIds = findExpiredBattleRoomIds(db.battleRooms, nowMs, options);
  if (deletedIds.length > 0) {
    const deletedSet = new Set(deletedIds);
    for (const room of db.battleRooms) {
      if (!deletedSet.has(room.id)) continue;
      if (room.status === 'finished' && room.participants.length > 0) {
        savedSubmissionsCount += upsertBattleRoomSubmissionsLocal(
          db,
          room,
          room.finishedAt || room.endsAt || new Date(nowMs).toISOString()
        );
      }
    }
    db.battleRooms = db.battleRooms.filter((r) => !deletedSet.has(r.id));
  }

  if (autoFinishedIds.length > 0 || deletedIds.length > 0) {
    saveLocalDb();
  }
  return {
    deletedIds,
    deletedCount: deletedIds.length,
    autoFinishedIds,
    autoFinishedCount: autoFinishedIds.length,
    savedSubmissionsCount,
  };
}

interface AuthedRequest extends express.Request {
  authTeacher?: Omit<AdminTeacher, 'password'>;
  authToken?: string;
}

function readHeaderValue(
  req: express.Request,
  name: string
): string {
  const raw = req.headers[name];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return '';
}

function resolveSupabaseFromRequest(req?: express.Request): {
  client: SupabaseClient | null;
  url: string;
  anonKey: string;
  invalidReason?: string;
  envConfigured: boolean;
} {
  const envUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const envKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const envConfigured = Boolean(envUrl && envKey);

  const body = (req?.body ?? {}) as Record<string, unknown>;
  const bodyUrl = typeof body.supabaseUrl === 'string' ? body.supabaseUrl.trim() : '';
  const bodyKey =
    typeof body.supabaseAnonKey === 'string' ? body.supabaseAnonKey.trim() : '';
  const headerUrl = req ? readHeaderValue(req, 'x-supabase-url') : '';
  const headerKey = req ? readHeaderValue(req, 'x-supabase-anon-key') : '';

  const url = bodyUrl || headerUrl || envUrl;
  const anonKey = bodyKey || headerKey || envKey;

  if (!url || !anonKey) {
    return { client: null, url: '', anonKey: '', envConfigured };
  }
  if (!isSafeRemoteSupabaseUrl(url)) {
    return {
      client: null,
      url: '',
      anonKey: '',
      envConfigured,
      invalidReason:
        'Supabase Project URL không hợp lệ hoặc không thuộc máy chủ công khai được phép kết nối.',
    };
  }
  try {
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return { client, url, anonKey, envConfigured };
  } catch {
    return {
      client: null,
      url: '',
      anonKey: '',
      envConfigured,
      invalidReason: 'Không thể khởi tạo kết nối tới Supabase.',
    };
  }
}

function isMissingSchemaError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('42p01') ||
    msg.includes('pgrst205')
  );
}

function asyncHandler(
  fn: (
    req: AuthedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => Promise<unknown>
) {
  return (
    req: AuthedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      if (err instanceof SupabaseStoreError) {
        return res.status(err.status).json({ error: err.message });
      }
      const message =
        err instanceof Error ? err.message : 'Lỗi máy chủ không xác định.';
      return res.status(500).json({ error: message });
    });
  };
}

function upsertRemoteTeacherIntoLocalDb(
  remoteRow: Record<string, unknown>,
  verifiedPlainPassword?: string
): AdminTeacher | null {
  const db = getLocalDb();
  const email = String(remoteRow.email ?? '').trim().toLowerCase();
  const userId = String(remoteRow.user_id ?? remoteRow.id ?? email).trim();
  if (!email || !userId) return null;

  const remoteHash =
    typeof remoteRow.password_hash === 'string'
      ? remoteRow.password_hash.trim()
      : '';
  const idx = db.teachers.findIndex(
    (t) => t.userId === userId || t.email.trim().toLowerCase() === email
  );
  const existing = idx >= 0 ? db.teachers[idx] : undefined;
  const nextPassword = remoteHash
    ? hashTeacherPassword(remoteHash)
    : verifiedPlainPassword
      ? hashTeacherPassword(verifiedPlainPassword)
      : existing?.password || '';

  const nextTeacher: AdminTeacher = {
    userId: userId || existing?.userId || email,
    fullName:
      String(remoteRow.full_name ?? existing?.fullName ?? email).trim() || email,
    email,
    password: nextPassword,
    role: normalizeAdminRole(
      typeof remoteRow.role === 'string' ? remoteRow.role : existing?.role
    ),
    status: normalizeTeacherStatus(
      typeof remoteRow.status === 'string' ? remoteRow.status : existing?.status
    ),
    createdAt: String(
      remoteRow.created_at ?? existing?.createdAt ?? new Date().toISOString()
    ),
  };

  if (idx >= 0) {
    db.teachers[idx] = nextTeacher;
  } else {
    db.teachers.push(nextTeacher);
  }
  saveLocalDb();
  return nextTeacher;
}

async function resolveAuthenticatedTeacher(
  req: AuthedRequest,
  userId: string,
  emailHint?: string
): Promise<AdminTeacher | null> {
  const findLocal = () => {
    const teachers = getLocalDb().teachers;
    return (
      teachers.find((t) => t.userId === userId) ??
      (emailHint
        ? teachers.find(
            (t) =>
              t.email.trim().toLowerCase() === emailHint.trim().toLowerCase()
          )
        : undefined) ??
      null
    );
  };

  const { client: sbClient } = resolveSupabaseFromRequest(req);
  if (sbClient) {
    try {
      const { teacher, tableHasRows } = await getTeacherFromSupabaseById(
        sbClient,
        userId,
        emailHint
      );
      if (teacher) return teacher;
      if (tableHasRows) return null;
      // If admin_teachers table is still empty (0 rows), fall back to seed teachers
      return findLocal();
    } catch {
      return findLocal();
    }
  }
  return findLocal();
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const xfProto = readHeaderValue(req, 'x-forwarded-proto').toLowerCase();
  if (xfProto.split(',')[0]?.trim() === 'https') return true;
  const origin = readHeaderValue(req, 'origin').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = readHeaderValue(req, 'referer').toLowerCase();
  if (referer.startsWith('https://')) return true;
  return false;
}

function extractRequestAuth(req: express.Request): {
  token: string;
  source: 'bearer' | 'cookie';
} | null {
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  if (bearerToken) {
    return { token: bearerToken, source: 'bearer' };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim() || '';
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  return null;
}

function isCookieMutationAllowed(req: express.Request): boolean {
  if (readHeaderValue(req, 'x-requested-with')) return true;
  const origin = readHeaderValue(req, 'origin');
  const xfHost = readHeaderValue(req, 'x-forwarded-host');
  const host = xfHost || readHeaderValue(req, 'host');
  return isSameOriginHeaderMatch(origin, host);
}

function setAuthSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string
): void {
  res.setHeader(
    'Set-Cookie',
    buildSessionCookieHeader(token, { secure: isHttpsRequest(req) })
  );
  res.setHeader('Cache-Control', 'no-store');
}

function clearAuthSessionCookie(
  req: express.Request,
  res: express.Response
): void {
  res.setHeader(
    'Set-Cookie',
    buildClearSessionCookieHeader({ secure: isHttpsRequest(req) })
  );
  res.setHeader('Cache-Control', 'no-store');
}

function requireAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const extracted = extractRequestAuth(req);
  if (!extracted) {
    return res.status(401).json({
      error:
        'Phiên đăng nhập hết hạn hoặc chưa xác thực. Vui lòng đăng nhập lại.',
    });
  }

  const method = req.method.toUpperCase();
  if (
    extracted.source === 'cookie' &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    !isCookieMutationAllowed(req)
  ) {
    return res.status(403).json({
      error: 'Yêu cầu không hợp lệ (thiếu xác thực nguồn gốc phiên).',
    });
  }

  const session = verifySessionPayload(extracted.token);
  if (!session) {
    if (extracted.source === 'cookie') {
      clearAuthSessionCookie(req, res);
    }
    return res.status(401).json({
      error:
        'Phiên đăng nhập hết hạn hoặc chưa xác thực. Vui lòng đăng nhập lại.',
    });
  }

  void resolveAuthenticatedTeacher(req, session.userId, session.email)
    .then((found) => {
      if (!found) {
        if (extracted.source === 'cookie') {
          clearAuthSessionCookie(req, res);
        }
        return res.status(401).json({
          error: 'Tài khoản giáo viên không còn tồn tại trong hệ thống.',
        });
      }
      if (normalizeTeacherStatus(found.status) === 'locked') {
        if (extracted.source === 'cookie') {
          clearAuthSessionCookie(req, res);
        }
        return res.status(401).json({
          error: 'Tài khoản giáo viên đã bị tạm khóa.',
        });
      }
      const { password: _pw, ...safeTeacher } = found;
      req.authTeacher = {
        ...safeTeacher,
        role: normalizeAdminRole(safeTeacher.role),
        status: normalizeTeacherStatus(safeTeacher.status),
      };
      req.authToken = extracted.token;
      return next();
    })
    .catch((err) => next(err));
}

function requireRoles(...allowedRoles: AdminRole[]) {
  return (
    req: AuthedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    requireAuth(req, res, () => {
      const role = req.authTeacher?.role;
      if (!role || !allowedRoles.includes(role)) {
        return res.status(403).json({
          error: 'Tài khoản của bạn không đủ quyền thực hiện thao tác này.',
        });
      }
      return next();
    });
  };
}

export interface CreateAppOptions {
  parseQuestionFromImage?: (
    input: ParseQuestionImageInput
  ) => Promise<ParseQuestionImageResult>;
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  const parseQuestionFromImage =
    options.parseQuestionFromImage ?? parseQuestionFromImageWithGemini;

  const localLiveSubscribers = new Set<(kind: 'activity' | 'battle') => void>();
  const broadcastLocalLiveEvent = (kind: 'activity' | 'battle' = 'activity') => {
    for (const notifyClient of localLiveSubscribers) {
      try {
        notifyClient(kind);
      } catch {
        // Ignore broken SSE listeners
      }
    }
  };

  // Support rewritten serverless paths (?__path=...) and stripped /api prefixes
  app.use((req, _res, next) => {
    if (req.url) {
      try {
        const parsed = new URL(req.url, 'http://localhost');
        const pathParam = parsed.searchParams.get('__path');
        if (pathParam !== null) {
          parsed.searchParams.delete('__path');
          const qs = parsed.searchParams.toString();
          const targetPathname =
            parsed.pathname === '/api/index' || parsed.pathname === '/api'
              ? (() => {
                  const cleanSub = pathParam.replace(/^\/+/, '');
                  return cleanSub ? `/api/${cleanSub}` : '/api';
                })()
              : parsed.pathname;
          req.url = `${targetPathname}${qs ? `?${qs}` : ''}`;
        } else if (
          !req.url.startsWith('/api') &&
          (req.url.startsWith('/health') || req.url.startsWith('/auth/'))
        ) {
          req.url = `/api${req.url}`;
        }
      } catch {
        // Ignore malformed URLs and pass through
      }
    }
    next();
  });

  // --- Health ---
  app.get('/api/health', (req, res) => {
    const { client, envConfigured } = resolveSupabaseFromRequest(req);
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      persistence: client ? 'supabase' : 'local',
      supabaseConfigured: Boolean(client),
      envConfigured,
    });
  });

  // --- Auth & Teachers ---
  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const { email, password } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ error: 'Vui lòng nhập email và mật khẩu.' });
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        return res
          .status(400)
          .json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
      }

      const { client: sbClient } = resolveSupabaseFromRequest(req);
      const localDb = getLocalDb();
      let supabaseTableHasRows = false;

      if (sbClient) {
        try {
          let remoteRow: Record<string, unknown> | null = null;
          try {
            const foundRemote = await findAdminTeacherInSupabaseByEmail(
              sbClient,
              cleanEmail
            );
            remoteRow = foundRemote.row;
            supabaseTableHasRows = foundRemote.tableHasRows;
          } catch {
            // Table may not exist yet; allow auth/local fallback below
          }

          if (remoteRow) {
            const remoteHash =
              typeof remoteRow.password_hash === 'string'
                ? remoteRow.password_hash.trim()
                : '';
            let verified = remoteHash
              ? verifyTeacherPassword(password, remoteHash)
              : false;

            if (!verified) {
              try {
                const { data: authData, error: authErr } =
                  await sbClient.auth.signInWithPassword({
                    email: cleanEmail,
                    password,
                  });
                if (!authErr && authData.user) {
                  verified = true;
                }
              } catch {
                // Ignore Supabase Auth errors here
              }
            }

            if (!verified && !remoteHash) {
              const localMatch = localDb.teachers.find(
                (t) => t.email.trim().toLowerCase() === cleanEmail
              );
              if (
                localMatch &&
                verifyTeacherPassword(password, localMatch.password)
              ) {
                verified = true;
              }
            }

            if (!verified) {
              return res.status(401).json({
                error: 'Email hoặc mật khẩu giáo viên không chính xác.',
              });
            }

            const synced = upsertRemoteTeacherIntoLocalDb(remoteRow, password);
            if (!synced) {
              return res.status(500).json({
                error: 'Dữ liệu tài khoản giáo viên trên Supabase không hợp lệ.',
              });
            }

            const teacherStatus = normalizeTeacherStatus(synced.status);
            if (teacherStatus === 'locked') {
              return res.status(403).json({
                error:
                  'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ Giáo viên Master.',
              });
            }

            const token = signSessionToken(synced.userId, synced.email);
            setAuthSessionCookie(req, res, token);
            const { password: _pw, ...safeTeacher } = synced;
            return res.json({
              teacher: {
                ...safeTeacher,
                role: normalizeAdminRole(safeTeacher.role),
                status: teacherStatus,
              },
              token,
              authSource: 'supabase' as const,
            });
          }

          // Try Supabase Auth directly if not matched in admin_teachers by email
          const { data: authData, error: authErr } =
            await sbClient.auth.signInWithPassword({
              email: cleanEmail,
              password,
            });
          if (!authErr && authData.user) {
            const byUidLookup = await getTeacherFromSupabaseById(
              sbClient,
              authData.user.id,
              cleanEmail
            ).catch(() => ({ teacher: null, tableHasRows: supabaseTableHasRows }));

            const existingRemote = byUidLookup.teacher;
            const localFallback = localDb.teachers.find(
              (t) => t.email.trim().toLowerCase() === cleanEmail
            );
            const mergedRow: Record<string, unknown> = existingRemote
              ? {
                  user_id: existingRemote.userId,
                  full_name: existingRemote.fullName,
                  email: existingRemote.email,
                  password_hash: existingRemote.password,
                  role: existingRemote.role,
                  status: existingRemote.status,
                  created_at: existingRemote.createdAt,
                }
              : {
                  user_id: authData.user.id,
                  full_name:
                    (authData.user.user_metadata?.full_name as
                      | string
                      | undefined) ||
                    localFallback?.fullName ||
                    cleanEmail,
                  email: authData.user.email || cleanEmail,
                  password_hash: hashTeacherPassword(password),
                  role: localFallback?.role || 'teacher_lv1',
                  status: localFallback?.status || 'active',
                  created_at:
                    localFallback?.createdAt || new Date().toISOString(),
                };

            const synced = upsertRemoteTeacherIntoLocalDb(mergedRow, password);
            if (synced) {
              if (!existingRemote) {
                // Best-effort persist into admin_teachers so follow-up /api/bootstrap succeeds across serverless instances
                await upsertSingleTeacherOnSupabaseServer(sbClient, synced).catch(
                  () => null
                );
              }
              const teacherStatus = normalizeTeacherStatus(synced.status);
              if (teacherStatus === 'locked') {
                return res.status(403).json({
                  error:
                    'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ Giáo viên Master.',
                });
              }
              const token = signSessionToken(synced.userId, synced.email);
              setAuthSessionCookie(req, res, token);
              const { password: _pw, ...safeTeacher } = synced;
              return res.json({
                teacher: {
                  ...safeTeacher,
                  role: normalizeAdminRole(safeTeacher.role),
                  status: teacherStatus,
                },
                token,
                authSource: 'supabase' as const,
              });
            }
          }

          if (supabaseTableHasRows) {
            return res.status(401).json({
              error: 'Email hoặc mật khẩu giáo viên không chính xác.',
            });
          }
        } catch {
          // Allow fallback to local seed when Supabase table isn't created yet or unreachable
        }
      }

      const found = localDb.teachers.find(
        (t) =>
          t.email.toLowerCase() === cleanEmail &&
          verifyTeacherPassword(password, t.password)
      );
      if (!found) {
        return res
          .status(401)
          .json({ error: 'Email hoặc mật khẩu giáo viên không chính xác.' });
      }
      const teacherStatus = normalizeTeacherStatus(found.status);
      if (teacherStatus === 'locked') {
        return res.status(403).json({
          error:
            'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ Giáo viên Master.',
        });
      }
      const token = signSessionToken(found.userId, found.email);
      setAuthSessionCookie(req, res, token);
      const { password: _pw, ...safeTeacher } = found;
      return res.json({
        teacher: {
          ...safeTeacher,
          role: normalizeAdminRole(safeTeacher.role),
          status: teacherStatus,
        },
        token,
        authSource: 'local' as const,
      });
    })
  );

  app.get(
    '/api/auth/session',
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const extracted = extractRequestAuth(req);
      if (!extracted) {
        return res.json({ authenticated: false, teacher: null });
      }
      const session = verifySessionPayload(extracted.token);
      if (!session) {
        if (extracted.source === 'cookie') {
          clearAuthSessionCookie(req, res);
        }
        return res.json({ authenticated: false, teacher: null });
      }
      const found = await resolveAuthenticatedTeacher(
        req,
        session.userId,
        session.email
      );
      if (!found || normalizeTeacherStatus(found.status) === 'locked') {
        if (extracted.source === 'cookie') {
          clearAuthSessionCookie(req, res);
        }
        return res.json({ authenticated: false, teacher: null });
      }
      const { password: _pw, ...safeTeacher } = found;
      const { client: sbClient } = resolveSupabaseFromRequest(req);
      return res.json({
        authenticated: true,
        teacher: {
          ...safeTeacher,
          role: normalizeAdminRole(safeTeacher.role),
          status: normalizeTeacherStatus(safeTeacher.status),
        },
        authSource: sbClient ? ('supabase' as const) : ('local' as const),
      });
    })
  );

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    const extracted = extractRequestAuth(req);
    if (extracted?.source === 'cookie' && !isCookieMutationAllowed(req)) {
      return res.status(403).json({
        error: 'Yêu cầu không hợp lệ (thiếu xác thực nguồn gốc phiên).',
      });
    }
    if (extracted?.token) {
      revokedTokens.add(extracted.token);
    }
    clearAuthSessionCookie(req, res);
    return res.json({ ok: true });
  });

  app.get(
    '/api/bootstrap',
    requireAuth,
    asyncHandler(async (req, res) => {
      const canViewTeachers =
        req.authTeacher?.role === 'teacher_lv2' ||
        req.authTeacher?.role === 'master';
      const { client: sbClient } = resolveSupabaseFromRequest(req);
      const localDb = getLocalDb();

      if (sbClient) {
        try {
          await cleanupExpiredBattleRoomsOnSupabase(sbClient).catch(
            () => undefined
          );
          const remoteDb = await fetchAdminDatabaseFromSupabase(sbClient, {
            includeTeachers: canViewTeachers,
            seedFallbackTeachers: localDb.teachers,
          });
          const nowMs = Date.now();
          return res.json({
            ...remoteDb,
            serverNow: remoteDb.serverNow ?? new Date(nowMs).toISOString(),
            breakStates: remoteDb.breakStates.map((b) =>
              resolveBreakStateAtTime(b, nowMs)
            ),
            teachers: canViewTeachers ? sanitizeTeachers(remoteDb.teachers) : [],
          });
        } catch (err) {
          if (isMissingSchemaError(err)) {
            const nowMs = Date.now();
            cleanupExpiredBattleRoomsLocal(nowMs);
            return res.json({
              ...localDb,
              serverNow: new Date(nowMs).toISOString(),
              breakStates: localDb.breakStates.map((b) =>
                resolveBreakStateAtTime(b, nowMs)
              ),
              teachers: canViewTeachers ? sanitizeTeachers(localDb.teachers) : [],
            });
          }
          throw err;
        }
      }

      const nowMs = Date.now();
      cleanupExpiredBattleRoomsLocal(nowMs);
      return res.json({
        ...localDb,
        serverNow: new Date(nowMs).toISOString(),
        breakStates: localDb.breakStates.map((b) =>
          resolveBreakStateAtTime(b, nowMs)
        ),
        teachers: canViewTeachers ? sanitizeTeachers(localDb.teachers) : [],
      });
    })
  );

  app.get('/api/supabase/realtime-config', requireAuth, (req, res) => {
    const { client, url, anonKey } = resolveSupabaseFromRequest(req);
    return res.json({
      configured: Boolean(client && url && anonKey),
      url: client ? url : '',
      anonKey: client ? anonKey : '',
    });
  });

  app.get(
    '/api/live-activity',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const { client: sbClient } = resolveSupabaseFromRequest(req);
      const localDb = getLocalDb();
      const includeBattle = req.authTeacher?.role === 'master';
      if (sbClient) {
        try {
          const live = await fetchLiveActivityFromSupabase(sbClient, {
            includeBattle,
          });
          return res.json(live);
        } catch (err) {
          if (!isMissingSchemaError(err)) {
            throw err;
          }
        }
      }
      const nowMs = Date.now();
      return res.json({
        serverNow: new Date(nowMs).toISOString(),
        submissions: localDb.submissions,
        breakStates: localDb.breakStates.map((b) =>
          resolveBreakStateAtTime(b, nowMs)
        ),
        ...(includeBattle
          ? {
              battleConfigs: localDb.battleConfigs,
              battleRooms: localDb.battleRooms,
            }
          : {}),
      });
    })
  );

  app.get('/api/live-events', requireAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const sendActivity = (kind: 'activity' | 'battle') => {
      res.write(`event: ${kind}\ndata: ${Date.now()}\n\n`);
    };
    localLiveSubscribers.add(sendActivity);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);
    if (typeof keepAlive.unref === 'function') {
      keepAlive.unref();
    }

    req.on('close', () => {
      clearInterval(keepAlive);
      localLiveSubscribers.delete(sendActivity);
    });
  });

  // --- Supabase Diagnostics, Seed & Storage ---
  app.post(
    '/api/supabase/test',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client, invalidReason } = resolveSupabaseFromRequest(req);
      if (!client) {
        return res.status(400).json({
          error:
            invalidReason ||
            'Chưa cấu hình Supabase URL và Anon Key (trên trình duyệt hoặc biến môi trường máy chủ).',
        });
      }
      const report = await testSupabaseConnectionOnServer(client, getLocalDb());
      return res.json(report);
    })
  );

  app.post(
    '/api/supabase/sample',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client, invalidReason } = resolveSupabaseFromRequest(req);
      if (!client) {
        return res.status(400).json({
          error:
            invalidReason ||
            'Chưa cấu hình Supabase URL và Anon Key (trên trình duyệt hoặc biến môi trường máy chủ).',
        });
      }
      const sample = await fetchSupabaseSampleQuestionsOnServer(client);
      return res.json(sample);
    })
  );

  app.post(
    '/api/supabase/seed',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client, invalidReason } = resolveSupabaseFromRequest(req);
      if (!client) {
        return res.status(400).json({
          error:
            invalidReason ||
            'Chưa cấu hình Supabase URL và Anon Key hợp lệ để đồng bộ dữ liệu.',
        });
      }
      const useSample = Boolean(req.body?.useSeedSample);
      const sourceDb: AdminDatabase = useSample
        ? createHashedSeedDatabase()
        : getLocalDb();
      const result = await seedDatabaseToSupabase(client, sourceDb);
      const report = await testSupabaseConnectionOnServer(client, sourceDb);
      return res.json({ ...result, report });
    })
  );

  app.post(
    '/api/storage/hotspot-upload',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client, invalidReason } = resolveSupabaseFromRequest(req);
      if (!client) {
        return res.status(400).json({
          error:
            invalidReason ||
            'Chưa cấu hình Supabase để tải ảnh Hotspot lên Storage.',
        });
      }
      const { base64DataUrl, fileName, mimeType } = (req.body ?? {}) as {
        base64DataUrl?: string;
        fileName?: string;
        mimeType?: string;
      };
      if (!base64DataUrl) {
        return res.status(400).json({ error: 'Thiếu dữ liệu ảnh tải lên.' });
      }
      const uploaded = await uploadHotspotImageOnSupabaseServer(client, {
        base64DataUrl,
        fileName,
        mimeType,
      });
      return res.json(uploaded);
    })
  );

  app.post(
    '/api/storage/hotspot-delete',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client, invalidReason } = resolveSupabaseFromRequest(req);
      if (!client) {
        return res.status(400).json({
          error:
            invalidReason ||
            'Chưa cấu hình Supabase để xóa ảnh khỏi Storage.',
        });
      }
      const { urls, paths, excludeQuestionId } = (req.body ?? {}) as {
        urls?: unknown;
        paths?: unknown;
        excludeQuestionId?: unknown;
      };
      const cleanUrls = Array.isArray(urls)
        ? urls.map((u) => String(u ?? '').trim()).filter(Boolean)
        : [];
      const cleanPaths = Array.isArray(paths)
        ? paths.map((p) => String(p ?? '').trim()).filter(Boolean)
        : [];
      if (cleanUrls.length === 0 && cleanPaths.length === 0) {
        return res
          .status(400)
          .json({ error: 'Thiếu URL hoặc đường dẫn ảnh cần xóa khỏi Storage.' });
      }
      const result = await deleteHotspotImagesOnSupabaseServer(client, {
        urls: cleanUrls,
        paths: cleanPaths,
        excludeQuestionId:
          typeof excludeQuestionId === 'string'
            ? excludeQuestionId.trim() || undefined
            : undefined,
      });
      return res.json(result);
    })
  );

  // --- Teachers (Master only) ---
  app.post(
    '/api/teachers/sync-supabase',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client, invalidReason } = resolveSupabaseFromRequest(req);
      if (!client) {
        return res.status(400).json({
          error:
            invalidReason ||
            'Chưa cấu hình Supabase URL và Anon Key hợp lệ để đồng bộ giáo viên.',
        });
      }
      const db = getLocalDb();
      const syncRes = await syncTeachersToSupabaseServer(client, db.teachers);
      if (!syncRes.ok) {
        return res.status(502).json({
          error: `Không thể đẩy danh sách giáo viên lên Supabase: ${syncRes.error}`,
        });
      }
      return res.json({
        ok: true,
        count: syncRes.count ?? 0,
        message: `Đã đồng bộ ${syncRes.count ?? 0} tài khoản giáo viên lên bảng public.admin_teachers của Supabase.`,
      });
    })
  );

  app.post(
    '/api/teachers/pull-supabase',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client, invalidReason } = resolveSupabaseFromRequest(req);
      if (!client) {
        return res.status(400).json({
          error:
            invalidReason ||
            'Chưa cấu hình Supabase URL và Anon Key hợp lệ để lấy danh sách giáo viên.',
        });
      }
      const { data, error } = await client
        .from('admin_teachers')
        .select('user_id, full_name, email, password_hash, role, status, created_at')
        .order('created_at', { ascending: true });

      if (error) {
        return res.status(502).json({
          error: `Không thể đọc bảng public.admin_teachers từ Supabase: ${error.message}`,
        });
      }
      const db = getLocalDb();
      const remoteRows = Array.isArray(data)
        ? (data as Array<Record<string, unknown>>)
        : [];
      if (remoteRows.length === 0) {
        return res.json({
          ok: true,
          addedCount: 0,
          updatedCount: 0,
          total: db.teachers.length,
          teachers: sanitizeTeachers(db.teachers),
          message:
            'Bảng public.admin_teachers trên Supabase hiện đang trống (0 dòng).',
        });
      }

      const { merged, addedCount, updatedCount } = mergeRemoteTeachersWithLocal(
        db.teachers,
        remoteRows
      );
      db.teachers = merged.map((t) => ({
        ...t,
        password: t.password ? hashTeacherPassword(t.password) : '',
      }));
      saveLocalDb();

      return res.json({
        ok: true,
        addedCount,
        updatedCount,
        total: db.teachers.length,
        teachers: sanitizeTeachers(db.teachers),
        message: `Đã lấy danh sách giáo viên từ Supabase (thêm mới ${addedCount}, cập nhật ${updatedCount}).`,
      });
    })
  );

  app.post(
    '/api/teachers',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { fullName, email, password, role, status } = req.body ?? {};
      if (!fullName || !email || !password) {
        return res
          .status(400)
          .json({ error: 'Thiếu họ tên, email hoặc mật khẩu.' });
      }
      const cleanEmail = String(email).trim().toLowerCase();
      const nextRole = normalizeAdminRole(
        typeof role === 'string' ? role : 'teacher_lv1'
      );
      const nextStatus: TeacherAccountStatus = normalizeTeacherStatus(
        typeof status === 'string' ? status : 'active'
      );
      const { client: sbClient, invalidReason } = resolveSupabaseFromRequest(req);

      if (sbClient) {
        const remoteTeachers = await listTeachersFromSupabase(sbClient);
        if (
          remoteTeachers.some((t) => t.email.toLowerCase() === cleanEmail)
        ) {
          return res.status(409).json({ error: 'Email giáo viên đã tồn tại.' });
        }
        const teacher: AdminTeacher = {
          userId: makeId('teacher'),
          fullName: String(fullName).trim(),
          email: cleanEmail,
          password: hashTeacherPassword(String(password)),
          role: nextRole,
          status: nextStatus,
          createdAt: new Date().toISOString(),
        };
        const supabaseSync = await upsertSingleTeacherOnSupabaseServer(
          sbClient,
          teacher
        );
        if (!supabaseSync.ok) {
          return res.status(502).json({
            error:
              supabaseSync.error || 'Không thể lưu tài khoản giáo viên lên Supabase.',
          });
        }
        const localDb = getLocalDb();
        if (!localDb.teachers.some((t) => t.userId === teacher.userId)) {
          localDb.teachers.push(teacher);
          saveLocalDb();
        }
        const { password: _pw, ...safe } = teacher;
        return res.status(201).json({ ...safe, supabaseSync });
      }

      const db = getLocalDb();
      if (db.teachers.some((t) => t.email.toLowerCase() === cleanEmail)) {
        return res.status(409).json({ error: 'Email giáo viên đã tồn tại.' });
      }
      const teacher: AdminTeacher = {
        userId: makeId('teacher'),
        fullName: String(fullName).trim(),
        email: cleanEmail,
        password: hashTeacherPassword(String(password)),
        role: nextRole,
        status: nextStatus,
        createdAt: new Date().toISOString(),
      };
      db.teachers.push(teacher);
      saveLocalDb();
      const supabaseSync: SupabaseSyncStatus = invalidReason
        ? { configured: true, ok: false, error: invalidReason }
        : { configured: false, ok: true };
      const { password: _pw, ...safe } = teacher;
      return res.status(201).json({ ...safe, supabaseSync });
    })
  );

  app.put(
    '/api/teachers/:userId',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { userId } = req.params;
      const { fullName, email, password, role, status } = req.body ?? {};
      const { client: sbClient, invalidReason } = resolveSupabaseFromRequest(req);

      if (sbClient) {
        const remoteTeachers = await listTeachersFromSupabase(sbClient);
        const teacher = remoteTeachers.find((t) => t.userId === userId);
        if (!teacher) {
          return res.status(404).json({ error: 'Không tìm thấy giáo viên.' });
        }
        const nextRole =
          typeof role === 'string' ? normalizeAdminRole(role) : teacher.role;
        const nextStatus: TeacherAccountStatus =
          typeof status === 'string'
            ? normalizeTeacherStatus(status)
            : normalizeTeacherStatus(teacher.status);

        const masterCheck = canDeleteOrDemoteMaster(
          remoteTeachers,
          userId,
          nextRole,
          nextStatus
        );
        if (!masterCheck.ok) {
          return res.status(400).json({ error: masterCheck.error });
        }
        if (req.authTeacher?.userId === userId && nextRole !== 'master') {
          return res.status(400).json({
            error: 'Không thể tự hạ quyền Master của tài khoản đang đăng nhập.',
          });
        }
        if (req.authTeacher?.userId === userId && nextStatus === 'locked') {
          return res.status(400).json({
            error: 'Không thể tự tạm khóa tài khoản đang đăng nhập.',
          });
        }

        const previousEmail = teacher.email;
        if (typeof email === 'string' && email.trim()) {
          const cleanEmail = email.trim().toLowerCase();
          if (
            cleanEmail !== teacher.email.toLowerCase() &&
            remoteTeachers.some(
              (t) =>
                t.userId !== userId && t.email.toLowerCase() === cleanEmail
            )
          ) {
            return res.status(409).json({
              error: 'Email giáo viên đã được tài khoản khác sử dụng.',
            });
          }
          teacher.email = cleanEmail;
        }
        if (typeof fullName === 'string' && fullName.trim()) {
          teacher.fullName = fullName.trim();
        }
        if (typeof password === 'string' && password.trim()) {
          teacher.password = hashTeacherPassword(password);
        }
        teacher.role = nextRole;
        teacher.status = nextStatus;

        const supabaseSync = await upsertSingleTeacherOnSupabaseServer(
          sbClient,
          teacher,
          previousEmail
        );
        if (!supabaseSync.ok) {
          return res.status(502).json({
            error:
              supabaseSync.error || 'Không thể cập nhật giáo viên trên Supabase.',
          });
        }

        const localDb = getLocalDb();
        const localIdx = localDb.teachers.findIndex((t) => t.userId === userId);
        if (localIdx >= 0) {
          localDb.teachers[localIdx] = teacher;
          saveLocalDb();
        }

        const { password: _pw, ...safe } = teacher;
        return res.json({ ...safe, supabaseSync });
      }

      const db = getLocalDb();
      const teacher = db.teachers.find((t) => t.userId === userId);
      if (!teacher) {
        return res.status(404).json({ error: 'Không tìm thấy giáo viên.' });
      }
      const nextRole =
        typeof role === 'string' ? normalizeAdminRole(role) : teacher.role;
      const nextStatus: TeacherAccountStatus =
        typeof status === 'string'
          ? normalizeTeacherStatus(status)
          : normalizeTeacherStatus(teacher.status);

      const masterCheck = canDeleteOrDemoteMaster(
        db.teachers,
        userId,
        nextRole,
        nextStatus
      );
      if (!masterCheck.ok) {
        return res.status(400).json({ error: masterCheck.error });
      }
      if (req.authTeacher?.userId === userId && nextRole !== 'master') {
        return res.status(400).json({
          error: 'Không thể tự hạ quyền Master của tài khoản đang đăng nhập.',
        });
      }
      if (req.authTeacher?.userId === userId && nextStatus === 'locked') {
        return res.status(400).json({
          error: 'Không thể tự tạm khóa tài khoản đang đăng nhập.',
        });
      }

      if (typeof email === 'string' && email.trim()) {
        const cleanEmail = email.trim().toLowerCase();
        if (
          cleanEmail !== teacher.email.toLowerCase() &&
          db.teachers.some(
            (t) => t.userId !== userId && t.email.toLowerCase() === cleanEmail
          )
        ) {
          return res.status(409).json({
            error: 'Email giáo viên đã được tài khoản khác sử dụng.',
          });
        }
        teacher.email = cleanEmail;
      }
      if (typeof fullName === 'string' && fullName.trim()) {
        teacher.fullName = fullName.trim();
      }
      if (typeof password === 'string' && password.trim()) {
        teacher.password = hashTeacherPassword(password);
      }
      teacher.role = nextRole;
      teacher.status = nextStatus;
      saveLocalDb();

      const supabaseSync: SupabaseSyncStatus = invalidReason
        ? { configured: true, ok: false, error: invalidReason }
        : { configured: false, ok: true };
      const { password: _pw, ...safe } = teacher;
      return res.json({ ...safe, supabaseSync });
    })
  );

  app.delete(
    '/api/teachers/:userId',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { userId } = req.params;
      if (req.authTeacher?.userId === userId) {
        return res
          .status(400)
          .json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
      }

      const { client: sbClient, invalidReason } = resolveSupabaseFromRequest(req);
      if (sbClient) {
        const remoteTeachers = await listTeachersFromSupabase(sbClient);
        const masterCheck = canDeleteOrDemoteMaster(remoteTeachers, userId);
        if (!masterCheck.ok) {
          return res.status(400).json({ error: masterCheck.error });
        }
        const removed = remoteTeachers.find((t) => t.userId === userId);
        if (!removed) {
          return res.status(404).json({ error: 'Không tìm thấy giáo viên.' });
        }
        const supabaseSync = await deleteTeacherOnSupabaseServer(
          sbClient,
          removed
        );
        if (!supabaseSync.ok) {
          return res.status(502).json({
            error:
              supabaseSync.error || 'Không thể xóa giáo viên trên Supabase.',
          });
        }
        const localDb = getLocalDb();
        localDb.teachers = localDb.teachers.filter((t) => t.userId !== userId);
        saveLocalDb();
        return res.json({ ok: true, supabaseSync });
      }

      const db = getLocalDb();
      const masterCheck = canDeleteOrDemoteMaster(db.teachers, userId);
      if (!masterCheck.ok) {
        return res.status(400).json({ error: masterCheck.error });
      }
      const idx = db.teachers.findIndex((t) => t.userId === userId);
      if (idx === -1) {
        return res.status(404).json({ error: 'Không tìm thấy giáo viên.' });
      }
      db.teachers.splice(idx, 1);
      saveLocalDb();
      const supabaseSync: SupabaseSyncStatus = invalidReason
        ? { configured: true, ok: false, error: invalidReason }
        : { configured: false, ok: true };
      return res.json({ ok: true, supabaseSync });
    })
  );

  // --- Schools (LV2 & Master) ---
  app.post(
    '/api/schools',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { name, district } = req.body ?? {};
      if (!name || !district) {
        return res
          .status(400)
          .json({ error: 'Thiếu tên trường hoặc quận/huyện.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const school = await createSchoolOnSupabase(client, {
          name: String(name),
          district: String(district),
        });
        return res.status(201).json(school);
      }
      const db = getLocalDb();
      const school: School = {
        id: makeId('school'),
        name: String(name).trim(),
        district: String(district).trim(),
        createdAt: new Date().toISOString(),
      };
      db.schools.push(school);
      saveLocalDb();
      return res.status(201).json(school);
    })
  );

  app.put(
    '/api/schools/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { name, district } = req.body ?? {};
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const school = await updateSchoolOnSupabase(client, req.params.id, {
          name: typeof name === 'string' ? name : undefined,
          district: typeof district === 'string' ? district : undefined,
        });
        return res.json(school);
      }
      const db = getLocalDb();
      const school = db.schools.find((s) => s.id === req.params.id);
      if (!school) return res.status(404).json({ error: 'Không tìm thấy trường.' });
      if (name) school.name = String(name).trim();
      if (district) school.district = String(district).trim();
      saveLocalDb();
      return res.json(school);
    })
  );

  app.delete(
    '/api/schools/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deleteSchoolOnSupabase(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const schoolId = req.params.id;
      const classIds = new Set(
        db.classes.filter((c) => c.schoolId === schoolId).map((c) => c.id)
      );
      const studentIds = new Set(
        db.students.filter((st) => classIds.has(st.classId)).map((st) => st.id)
      );
      db.schools = db.schools.filter((s) => s.id !== schoolId);
      db.classes = db.classes.filter((c) => c.schoolId !== schoolId);
      db.students = db.students.filter((st) => !classIds.has(st.classId));
      db.classTaskConfigs = db.classTaskConfigs.filter(
        (c) => !classIds.has(c.classId)
      );
      db.battleConfigs = db.battleConfigs.filter((c) => !classIds.has(c.classId));
      db.battleRooms = db.battleRooms.filter((r) => !classIds.has(r.classId));
      db.submissions = db.submissions.filter(
        (sub) => !studentIds.has(sub.studentId)
      );
      db.breakStates = db.breakStates.filter((b) => !studentIds.has(b.studentId));
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  // --- Classes (LV2 & Master) ---
  app.post(
    '/api/classes',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { schoolId, name, grade, primaryLevels } = req.body ?? {};
      if (!schoolId || !name || !grade) {
        return res.status(400).json({ error: 'Thiếu thông tin lớp học.' });
      }
      if (primaryLevels !== undefined) {
        const validLevels =
          Array.isArray(primaryLevels) &&
          primaryLevels.length > 0 &&
          primaryLevels.every((lv) => /^LV[1-9]\d*$/i.test(String(lv ?? '').trim()));
        if (!validLevels) {
          return res
            .status(400)
            .json({ error: 'Danh sách Level học chính không hợp lệ.' });
        }
      }
      const normalizedLevels = normalizeClassPrimaryLevels(
        primaryLevels,
        String(grade)
      );
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const cls = await createClassOnSupabase(client, {
          schoolId: String(schoolId),
          name: String(name),
          grade: String(grade),
          primaryLevels: normalizedLevels,
        });
        return res.status(201).json(cls);
      }
      const db = getLocalDb();
      const schoolExists = db.schools.some((s) => s.id === schoolId);
      if (!schoolExists) {
        return res.status(404).json({ error: 'Trường học không tồn tại.' });
      }
      const newClass: SchoolClass = {
        id: makeId('class'),
        schoolId: String(schoolId),
        name: String(name).trim(),
        grade: String(grade).trim(),
        primaryLevels: normalizedLevels,
        createdAt: new Date().toISOString(),
      };
      db.classes.push(newClass);
      saveLocalDb();
      return res.status(201).json(newClass);
    })
  );

  app.post(
    '/api/classes/batch',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { schoolId, rows } = req.body ?? {};
      if (!schoolId || !Array.isArray(rows) || rows.length === 0) {
        return res
          .status(400)
          .json({ error: 'Danh sách nhập lớp học không hợp lệ.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await batchCreateClassesOnSupabase(
          client,
          String(schoolId),
          rows
        );
        return res.status(201).json(result);
      }
      const db = getLocalDb();
      const schoolExists = db.schools.some((s) => s.id === schoolId);
      if (!schoolExists) {
        return res.status(404).json({ error: 'Trường học không tồn tại.' });
      }

      const existingNames = new Set(
        db.classes
          .filter((c) => c.schoolId === schoolId)
          .map((c) => c.name.trim().toLowerCase())
      );

      const created: SchoolClass[] = [];
      const skipped: string[] = [];

      for (const row of rows) {
        const name = String(row?.name ?? '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (existingNames.has(key)) {
          skipped.push(name);
          continue;
        }
        existingNames.add(key);

        const grade = normalizeSchoolClassGrade(String(row?.grade ?? ''), name);
        const cls: SchoolClass = {
          id: makeId('class'),
          schoolId: String(schoolId),
          name,
          grade,
          primaryLevels: getDefaultLevelsForClassGrade(grade),
          createdAt: new Date().toISOString(),
        };
        db.classes.push(cls);
        created.push(cls);
      }

      saveLocalDb();
      return res.status(201).json({ created, skipped });
    })
  );

  app.put(
    '/api/classes/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { name, grade, primaryLevels } = req.body ?? {};
      let validatedLevels: IC3Level[] | undefined;
      if (primaryLevels !== undefined) {
        const validLevels =
          Array.isArray(primaryLevels) &&
          primaryLevels.length > 0 &&
          primaryLevels.every((lv) => /^LV[1-9]\d*$/i.test(String(lv ?? '').trim()));
        if (!validLevels) {
          return res
            .status(400)
            .json({ error: 'Vui lòng chọn ít nhất 1 Level học chính hợp lệ (LV1, LV2, LV3).' });
        }
        validatedLevels = normalizeClassPrimaryLevels(
          primaryLevels,
          typeof grade === 'string' ? grade : undefined
        );
      }

      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const cls = await updateClassOnSupabase(client, req.params.id, {
          name: typeof name === 'string' ? name : undefined,
          grade: typeof grade === 'string' ? grade : undefined,
          primaryLevels: validatedLevels,
        });
        return res.json(cls);
      }
      const db = getLocalDb();
      const cls = db.classes.find((c) => c.id === req.params.id);
      if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp.' });
      if (typeof name === 'string' && name.trim()) cls.name = name.trim();
      if (typeof grade === 'string' && grade.trim()) cls.grade = grade.trim();
      if (validatedLevels !== undefined) {
        cls.primaryLevels = normalizeClassPrimaryLevels(validatedLevels, cls.grade);
      } else {
        cls.primaryLevels = resolveClassPrimaryLevels(cls);
      }
      saveLocalDb();
      return res.json(cls);
    })
  );

  app.post(
    '/api/classes/:id/sync-student-ranks',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { entries } = req.body ?? {};
      if (!Array.isArray(entries) || entries.length === 0) {
        return res
          .status(400)
          .json({ error: 'Danh sách cập nhật xếp loại học sinh không hợp lệ.' });
      }
      const deduped = new Map<string, StudentRank | null>();
      for (const raw of entries) {
        const studentId =
          typeof raw?.studentId === 'string' ? raw.studentId.trim() : '';
        if (!studentId || !isValidStudentRankInput(raw?.studentRank)) {
          return res.status(400).json({
            error: 'Dữ liệu xếp loại học sinh không hợp lệ (chỉ chấp nhận A, B, C, D hoặc trống).',
          });
        }
        deduped.set(studentId, normalizeStudentRank(raw?.studentRank));
      }
      const normalizedEntries = Array.from(deduped.entries()).map(
        ([studentId, studentRank]) => ({ studentId, studentRank })
      );

      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updatedCount = await syncClassStudentRanksOnSupabase(
          client,
          req.params.id,
          normalizedEntries
        );
        return res.json({ ok: true, updatedCount });
      }

      const db = getLocalDb();
      const cls = db.classes.find((c) => c.id === req.params.id);
      if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp.' });

      const studentMap = new Map(
        db.students
          .filter((s) => s.classId === req.params.id)
          .map((s) => [s.id, s])
      );
      for (const entry of normalizedEntries) {
        if (!studentMap.has(entry.studentId)) {
          return res.status(400).json({
            error: `Học sinh ${entry.studentId} không thuộc lớp ${req.params.id}.`,
          });
        }
      }
      for (const entry of normalizedEntries) {
        const st = studentMap.get(entry.studentId);
        if (st) {
          st.studentRank = entry.studentRank;
        }
      }
      saveLocalDb();
      return res.json({ ok: true, updatedCount: normalizedEntries.length });
    })
  );

  app.delete(
    '/api/classes/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deleteClassOnSupabase(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const classId = req.params.id;
      const studentIds = new Set(
        db.students.filter((st) => st.classId === classId).map((st) => st.id)
      );
      db.classes = db.classes.filter((c) => c.id !== classId);
      db.students = db.students.filter((st) => st.classId !== classId);
      db.classTaskConfigs = db.classTaskConfigs.filter(
        (c) => c.classId !== classId
      );
      db.battleConfigs = db.battleConfigs.filter((c) => c.classId !== classId);
      db.battleRooms = db.battleRooms.filter((r) => r.classId !== classId);
      db.submissions = db.submissions.filter(
        (sub) => !studentIds.has(sub.studentId)
      );
      db.breakStates = db.breakStates.filter((b) => !studentIds.has(b.studentId));
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  // --- Students (LV2 & Master) ---
  app.post(
    '/api/students',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const {
        classId,
        lastName,
        firstName,
        fullName,
        studentCode,
        alwaysBreakReady,
        studentRank,
      } = req.body ?? {};
      const nameParts = resolveStudentNameParts({ lastName, firstName, fullName });
      if (!classId || !nameParts.fullName || !studentCode) {
        return res
          .status(400)
          .json({ error: 'Thiếu lớp, họ tên hoặc mã học sinh.' });
      }
      if (!isValidStudentRankInput(studentRank)) {
        return res
          .status(400)
          .json({ error: 'Giá trị xếp loại học sinh không hợp lệ.' });
      }
      const normalizedRank = normalizeStudentRank(studentRank);
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const student = await createStudentOnSupabase(client, {
          classId: String(classId),
          lastName: nameParts.lastName,
          firstName: nameParts.firstName,
          fullName: nameParts.fullName,
          studentCode: String(studentCode),
          alwaysBreakReady: Boolean(alwaysBreakReady),
          studentRank: normalizedRank,
        });
        return res.status(201).json(student);
      }
      const db = getLocalDb();
      const cls = db.classes.find((c) => c.id === classId);
      if (!cls) return res.status(404).json({ error: 'Lớp học không tồn tại.' });
      const trimmedCode = String(studentCode).trim().toUpperCase();
      const duplicate = db.students.some(
        (s) =>
          s.classId === classId && s.studentCode.toUpperCase() === trimmedCode
      );
      if (duplicate) {
        return res
          .status(409)
          .json({ error: `Mã học sinh ${trimmedCode} đã tồn tại trong lớp.` });
      }
      const student: StudentProfile = {
        id: makeId('st'),
        classId: String(classId),
        lastName: nameParts.lastName,
        firstName: nameParts.firstName,
        fullName: nameParts.fullName,
        studentCode: trimmedCode,
        passwordHash: normalizeVietnamesePassword(nameParts.fullName),
        isCustomPassword: false,
        alwaysBreakReady: Boolean(alwaysBreakReady),
        studentRank: normalizedRank,
        createdAt: new Date().toISOString(),
      };
      db.students.push(student);
      saveLocalDb();
      return res.status(201).json(student);
    })
  );

  app.post(
    '/api/students/batch',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { classId, rows } = req.body ?? {};
      if (!classId || !Array.isArray(rows) || rows.length === 0) {
        return res
          .status(400)
          .json({ error: 'Danh sách nhập học sinh không hợp lệ.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await batchCreateStudentsOnSupabase(
          client,
          String(classId),
          rows
        );
        return res.status(201).json(result);
      }
      const db = getLocalDb();
      const cls = db.classes.find((c) => c.id === classId);
      if (!cls) return res.status(404).json({ error: 'Lớp học không tồn tại.' });

      const trackedCodes = db.students
        .filter((s) => s.classId === classId)
        .map((s) => s.studentCode.trim().toUpperCase())
        .filter(Boolean);
      const existingCodes = new Set(trackedCodes);

      const created: StudentProfile[] = [];
      const skipped: string[] = [];
      const batchBaseMs = Date.now();

      for (const row of rows) {
        const nameParts = resolveStudentNameParts({
          lastName: row?.lastName,
          firstName: row?.firstName,
          fullName: row?.fullName,
        });
        if (!nameParts.fullName) continue;

        const explicitCode = String(row.studentCode ?? '').trim().toUpperCase();
        let studentCode = explicitCode;
        if (studentCode) {
          if (existingCodes.has(studentCode)) {
            skipped.push(studentCode);
            continue;
          }
        } else {
          studentCode = generateNextStudentCode(cls.name, trackedCodes);
        }

        existingCodes.add(studentCode);
        trackedCodes.push(studentCode);

        const student: StudentProfile = {
          id: makeId('st'),
          classId,
          lastName: nameParts.lastName,
          firstName: nameParts.firstName,
          fullName: nameParts.fullName,
          studentCode,
          passwordHash: normalizeVietnamesePassword(nameParts.fullName),
          isCustomPassword: false,
          alwaysBreakReady: false,
          studentRank: null,
          createdAt: new Date(batchBaseMs + created.length).toISOString(),
        };
        db.students.push(student);
        created.push(student);
      }

      saveLocalDb();
      return res.status(201).json({ created, skipped });
    })
  );

  app.put(
    '/api/students/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const { lastName, firstName, fullName, studentCode, alwaysBreakReady } = body;
      const hasRankField = Object.prototype.hasOwnProperty.call(body, 'studentRank');
      if (hasRankField && !isValidStudentRankInput(body.studentRank)) {
        return res
          .status(400)
          .json({ error: 'Giá trị xếp loại học sinh không hợp lệ.' });
      }
      const nextRank = hasRankField
        ? normalizeStudentRank(body.studentRank)
        : undefined;

      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updated = await updateStudentOnSupabase(client, req.params.id, {
          lastName: typeof lastName === 'string' ? lastName : undefined,
          firstName: typeof firstName === 'string' ? firstName : undefined,
          fullName: typeof fullName === 'string' ? fullName : undefined,
          studentCode: typeof studentCode === 'string' ? studentCode : undefined,
          alwaysBreakReady:
            typeof alwaysBreakReady === 'boolean' ? alwaysBreakReady : undefined,
          studentRank: nextRank,
        });
        return res.json(updated);
      }
      const db = getLocalDb();
      const student = db.students.find((s) => s.id === req.params.id);
      if (!student)
        return res.status(404).json({ error: 'Không tìm thấy học sinh.' });
      const currentParts = resolveStudentNameParts(student);
      student.lastName = currentParts.lastName;
      student.firstName = currentParts.firstName;
      student.fullName = currentParts.fullName;

      if (typeof lastName === 'string' || typeof firstName === 'string') {
        const nextLast =
          typeof lastName === 'string' ? lastName.trim() : student.lastName;
        const nextFirst =
          typeof firstName === 'string' ? firstName.trim() : student.firstName;
        const joined = joinStudentFullName(nextLast, nextFirst);
        if (joined) {
          student.lastName = nextLast;
          student.firstName = nextFirst;
          student.fullName = joined;
          if (!student.isCustomPassword) {
            student.passwordHash = normalizeVietnamesePassword(student.fullName);
          }
        }
      } else if (typeof fullName === 'string' && fullName.trim()) {
        const resolved = resolveStudentNameParts({ fullName });
        student.lastName = resolved.lastName;
        student.firstName = resolved.firstName;
        student.fullName = resolved.fullName;
        if (!student.isCustomPassword) {
          student.passwordHash = normalizeVietnamesePassword(student.fullName);
        }
      }
      if (typeof studentCode === 'string' && studentCode.trim()) {
        student.studentCode = studentCode.trim().toUpperCase();
      }
      if (typeof alwaysBreakReady === 'boolean') {
        student.alwaysBreakReady = alwaysBreakReady;
      }
      if (hasRankField) {
        student.studentRank = nextRank ?? null;
      }
      saveLocalDb();
      return res.json(student);
    })
  );

  app.delete(
    '/api/students/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deleteStudentOnSupabase(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const id = req.params.id;
      db.students = db.students.filter((s) => s.id !== id);
      db.submissions = db.submissions.filter((sub) => sub.studentId !== id);
      db.breakStates = db.breakStates.filter((b) => b.studentId !== id);
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  app.post(
    '/api/students/batch-delete',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { ids } = (req.body ?? {}) as { ids?: unknown };
      if (!Array.isArray(ids)) {
        return res
          .status(400)
          .json({ error: 'Danh sách học sinh cần xóa không hợp lệ.' });
      }
      const cleanIds = normalizeStudentDeleteIds(ids);
      if (cleanIds.length === 0) {
        return res
          .status(400)
          .json({ error: 'Chưa chọn học sinh nào để xóa.' });
      }
      if (cleanIds.length > 1000) {
        return res
          .status(400)
          .json({ error: 'Chỉ hỗ trợ xóa tối đa 1000 học sinh mỗi lần.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const deletedCount = await batchDeleteStudentsOnSupabase(
          client,
          cleanIds
        );
        return res.json({ ok: true, deletedCount });
      }
      const db = getLocalDb();
      const result = removeStudentsAndRelatedRecords(
        {
          students: db.students,
          submissions: db.submissions,
          breakStates: db.breakStates,
        },
        cleanIds
      );
      db.students = result.students;
      db.submissions = result.submissions;
      db.breakStates = result.breakStates;
      saveLocalDb();
      return res.json({ ok: true, deletedCount: result.deletedCount });
    })
  );

  app.post(
    '/api/students/:id/reset-password',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updated = await resetStudentPasswordOnSupabase(
          client,
          req.params.id
        );
        return res.json(updated);
      }
      const db = getLocalDb();
      const student = db.students.find((s) => s.id === req.params.id);
      if (!student)
        return res.status(404).json({ error: 'Không tìm thấy học sinh.' });
      student.passwordHash = normalizeVietnamesePassword(student.fullName);
      student.isCustomPassword = false;
      saveLocalDb();
      return res.json(student);
    })
  );

  app.post(
    '/api/classes/:id/reset-passwords',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const rawStudentIds = (req.body as { studentIds?: unknown } | undefined)
        ?.studentIds;
      let targetStudentIds: string[] | undefined;
      if (rawStudentIds !== undefined) {
        if (!Array.isArray(rawStudentIds)) {
          return res.status(400).json({
            error: 'Danh sách mã định danh học sinh không hợp lệ.',
          });
        }
        targetStudentIds = Array.from(
          new Set(
            rawStudentIds
              .map((id) => (typeof id === 'string' ? id.trim() : ''))
              .filter(Boolean)
          )
        );
        if (targetStudentIds.length === 0) {
          return res.status(400).json({
            error: 'Vui lòng chọn ít nhất 1 học sinh để đặt lại mật khẩu.',
          });
        }
      }

      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const count = await resetClassPasswordsOnSupabase(
          client,
          req.params.id,
          targetStudentIds
        );
        return res.json({ ok: true, count });
      }
      const db = getLocalDb();
      const classId = req.params.id;
      const targetSet = targetStudentIds ? new Set(targetStudentIds) : null;
      let count = 0;
      for (const student of db.students) {
        if (
          student.classId === classId &&
          (!targetSet || targetSet.has(student.id))
        ) {
          student.passwordHash = normalizeVietnamesePassword(student.fullName);
          student.isCustomPassword = false;
          count++;
        }
      }
      saveLocalDb();
      return res.json({ ok: true, count });
    })
  );

  app.post(
    '/api/classes/:id/reset-break-times',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const classId = req.params.id;
      const rawStudentIds = (req.body as { studentIds?: unknown } | undefined)
        ?.studentIds;
      let targetStudentIds: string[] | undefined;
      if (rawStudentIds !== undefined) {
        if (!Array.isArray(rawStudentIds)) {
          return res.status(400).json({
            error: 'Danh sách mã định danh học sinh không hợp lệ.',
          });
        }
        targetStudentIds = Array.from(
          new Set(
            rawStudentIds
              .map((id) => (typeof id === 'string' ? id.trim() : ''))
              .filter(Boolean)
          )
        );
        if (targetStudentIds.length === 0) {
          return res.status(400).json({
            error: 'Vui lòng chọn ít nhất 1 học sinh để reset thời gian giải lao.',
          });
        }
      }

      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await resetClassBreakTimesOnSupabase(
          client,
          classId,
          targetStudentIds
        );
        return res.json(result);
      }

      const db = getLocalDb();
      const cls = db.classes.find((c) => c.id === classId);
      if (!cls) {
        return res.status(404).json({ error: 'Không tìm thấy lớp học.' });
      }
      const taskCfg = db.classTaskConfigs.find((c) => c.classId === classId);
      const nowMs = Date.now();
      const result = selectStudentsForBreakReset({
        students: db.students,
        classId,
        targetStudentIds,
        tasks: taskCfg?.tasks ?? [],
        submissions: db.submissions,
        breakStates: db.breakStates,
        nowMs,
      });

      if (
        Array.isArray(targetStudentIds) &&
        targetStudentIds.length > 0 &&
        result.targetedStudents.length === 0
      ) {
        return res.status(404).json({
          error: 'Không tìm thấy học sinh phù hợp trong lớp học này.',
        });
      }

      for (const nextBreak of result.nextBreakStates) {
        const existingIdx = db.breakStates.findIndex(
          (b) => b.studentId === nextBreak.studentId
        );
        if (existingIdx >= 0) {
          db.breakStates[existingIdx] = nextBreak;
        } else {
          db.breakStates.push(nextBreak);
        }
      }

      if (result.nextBreakStates.length > 0) {
        saveLocalDb();
        broadcastLocalLiveEvent();
      }

      return res.json({
        ok: true,
        resetCount: result.activeResetCount,
        updatedCount: result.nextBreakStates.length,
        targetedCount: result.targetedStudents.length,
        skippedDemoCount: result.skippedDemoCount,
        serverNow: new Date(nowMs).toISOString(),
      });
    })
  );

  // --- Modules ---
  app.post(
    '/api/modules',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<IC3ModuleRecord>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const created = await createModuleOnSupabase(client, body);
        return res.status(201).json(created);
      }
      const db = getLocalDb();
      const level = String(body.level ?? '').trim().toUpperCase();
      const title = String(body.title ?? '').trim();
      const rawCode = String(body.code ?? level)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (!level || !title || !rawCode) {
        return res.status(400).json({ error: 'Thiếu Level, mã hoặc tên Mô-đun.' });
      }
      if (
        db.modules.some(
          (m) =>
            m.code.toLowerCase() === rawCode || m.level.toUpperCase() === level
        )
      ) {
        return res.status(409).json({
          error: `Mô-đun ${level} (${rawCode}) đã tồn tại trong CSDL.`,
        });
      }
      const created: IC3ModuleRecord = {
        id: makeId('mod'),
        code: rawCode,
        level,
        title,
        description: String(body.description ?? '').trim(),
        orderIndex: db.modules.length + 1,
        isEnabled: typeof body.isEnabled === 'boolean' ? body.isEnabled : true,
      };
      db.modules.push(created);
      saveLocalDb();
      return res.status(201).json(created);
    })
  );

  app.put(
    '/api/modules/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<IC3ModuleRecord>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updated = await updateModuleOnSupabase(
          client,
          req.params.id,
          body
        );
        return res.json(updated);
      }
      const db = getLocalDb();
      const mod = db.modules.find((m) => m.id === req.params.id);
      if (!mod) return res.status(404).json({ error: 'Không tìm thấy Mô-đun.' });
      const nextLevel =
        body.level !== undefined
          ? String(body.level).trim().toUpperCase()
          : mod.level;
      const nextTitle =
        body.title !== undefined ? String(body.title).trim() : mod.title;
      if (!nextLevel || !nextTitle) {
        return res
          .status(400)
          .json({ error: 'Level và tên Mô-đun không được để trống.' });
      }
      if (
        nextLevel !== mod.level &&
        db.modules.some(
          (m) => m.id !== mod.id && m.level.toUpperCase() === nextLevel
        )
      ) {
        return res
          .status(409)
          .json({ error: `Level ${nextLevel} đã tồn tại ở mô-đun khác.` });
      }
      const levelChanged = nextLevel !== mod.level;
      mod.level = nextLevel;
      mod.title = nextTitle;
      if (body.description !== undefined) {
        mod.description = String(body.description).trim();
      }
      if (typeof body.isEnabled === 'boolean') {
        mod.isEnabled = body.isEnabled;
      } else if (typeof mod.isEnabled !== 'boolean') {
        mod.isEnabled = true;
      }
      if (levelChanged) {
        for (const p of db.knowledgeParts) {
          if (p.module === mod.code) p.level = nextLevel;
        }
        for (const q of db.questions) {
          if (q.module === mod.code) q.level = nextLevel;
        }
      }
      saveLocalDb();
      return res.json(mod);
    })
  );

  app.delete(
    '/api/modules/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deleteModuleOnSupabase(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const mod = db.modules.find((m) => m.id === req.params.id);
      if (!mod) return res.status(404).json({ error: 'Không tìm thấy Mô-đun.' });
      const hasCategories = db.knowledgeCategories.some(
        (c) => c.module === mod.code
      );
      const hasParts = db.knowledgeParts.some((p) => p.module === mod.code);
      const hasQuestions = db.questions.some((q) => q.module === mod.code);
      if (hasCategories || hasParts || hasQuestions) {
        return res.status(400).json({
          error:
            'Mô-đun vẫn còn nhóm kiến thức, phần kiến thức hoặc câu hỏi. Vui lòng xóa dữ liệu bên trong trước.',
        });
      }
      db.modules = db.modules.filter((m) => m.id !== mod.id);
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  // --- Knowledge Categories ---
  app.post(
    '/api/knowledge-categories',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<KnowledgeCategoryRecord>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const created = await createCategoryOnSupabase(client, body);
        return res.status(201).json(created);
      }
      const db = getLocalDb();
      const modCode = String(body.module ?? '').trim();
      const cleanCode = String(body.code ?? '').trim().toUpperCase();
      const title = String(body.title ?? '').trim();
      if (!modCode || !cleanCode || !title) {
        return res.status(400).json({
          error: 'Thiếu thông tin Mô-đun, mã hoặc tên nhóm kiến thức.',
        });
      }
      const exists = db.knowledgeCategories.some(
        (c) => c.module === modCode && c.code.toUpperCase() === cleanCode
      );
      if (exists) {
        return res
          .status(409)
          .json({ error: `Nhóm ${cleanCode} đã tồn tại trong mô-đun này.` });
      }
      const siblings = db.knowledgeCategories.filter((c) => c.module === modCode);
      const created: KnowledgeCategoryRecord = {
        id: makeId('cat'),
        module: modCode,
        code: cleanCode,
        title,
        description: String(body.description ?? '').trim(),
        orderIndex: siblings.length + 1,
        isEnabled: typeof body.isEnabled === 'boolean' ? body.isEnabled : true,
      };
      db.knowledgeCategories.push(created);
      saveLocalDb();
      return res.status(201).json(created);
    })
  );

  app.put(
    '/api/knowledge-categories/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<KnowledgeCategoryRecord>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updated = await updateCategoryOnSupabase(
          client,
          req.params.id,
          body
        );
        return res.json(updated);
      }
      const db = getLocalDb();
      const cat = db.knowledgeCategories.find((c) => c.id === req.params.id);
      if (!cat)
        return res.status(404).json({ error: 'Không tìm thấy nhóm kiến thức.' });
      const nextTitle =
        body.title !== undefined ? String(body.title).trim() : cat.title;
      if (!nextTitle) {
        return res
          .status(400)
          .json({ error: 'Tên nhóm kiến thức không được để trống.' });
      }
      cat.title = nextTitle;
      if (body.description !== undefined) {
        cat.description = String(body.description).trim();
      }
      if (typeof body.isEnabled === 'boolean') {
        cat.isEnabled = body.isEnabled;
      } else if (typeof cat.isEnabled !== 'boolean') {
        cat.isEnabled = true;
      }
      saveLocalDb();
      return res.json(cat);
    })
  );

  app.delete(
    '/api/knowledge-categories/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deleteCategoryOnSupabase(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const cat = db.knowledgeCategories.find((c) => c.id === req.params.id);
      if (!cat)
        return res.status(404).json({ error: 'Không tìm thấy nhóm kiến thức.' });
      const catCode = cat.code.toUpperCase();
      const hasParts = db.knowledgeParts.some(
        (p) => p.module === cat.module && p.category.toUpperCase() === catCode
      );
      const hasQuestions = db.questions.some(
        (q) => q.module === cat.module && q.category.toUpperCase() === catCode
      );
      if (hasParts || hasQuestions) {
        return res.status(400).json({
          error:
            'Nhóm này vẫn còn phần kiến thức hoặc câu hỏi. Vui lòng xóa bên trong trước.',
        });
      }
      db.knowledgeCategories = db.knowledgeCategories.filter(
        (c) => c.id !== cat.id
      );
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  // --- Knowledge Parts ---
  app.post(
    '/api/knowledge-parts',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<KnowledgePart>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const created = await createPartOnSupabase(client, body);
        return res.status(201).json(created);
      }
      const db = getLocalDb();
      if (
        !body.module ||
        !body.level ||
        !body.category ||
        !body.code ||
        !body.title
      ) {
        return res.status(400).json({ error: 'Thiếu thông tin phần kiến thức.' });
      }
      const cleanCode = body.code.trim().toUpperCase();
      const exists = db.knowledgeParts.some(
        (p) =>
          p.module === body.module &&
          p.category === body.category &&
          p.code.toUpperCase() === cleanCode
      );
      if (exists) {
        return res
          .status(409)
          .json({ error: `Phần ${cleanCode} đã tồn tại trong nhóm này.` });
      }
      const siblings = db.knowledgeParts.filter(
        (p) => p.module === body.module && p.category === body.category
      );
      const created: KnowledgePart = {
        id: makeId('part'),
        module: body.module,
        level: body.level,
        category: body.category,
        code: cleanCode,
        title: body.title.trim(),
        description: (body.description || '').trim(),
        orderIndex: siblings.length + 1,
        isEnabled: typeof body.isEnabled === 'boolean' ? body.isEnabled : true,
      };
      db.knowledgeParts.push(created);
      saveLocalDb();
      return res.status(201).json(created);
    })
  );

  app.put(
    '/api/knowledge-parts/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<KnowledgePart>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updated = await updatePartOnSupabase(
          client,
          req.params.id,
          body
        );
        return res.json(updated);
      }
      const db = getLocalDb();
      const part = db.knowledgeParts.find((p) => p.id === req.params.id);
      if (!part)
        return res.status(404).json({ error: 'Không tìm thấy phần kiến thức.' });
      const nextTitle =
        body.title !== undefined ? String(body.title).trim() : part.title;
      if (!nextTitle) {
        return res
          .status(400)
          .json({ error: 'Tên phần kiến thức không được để trống.' });
      }
      part.title = nextTitle;
      if (body.description !== undefined) {
        part.description = String(body.description).trim();
      }
      if (typeof body.isEnabled === 'boolean') {
        part.isEnabled = body.isEnabled;
      } else if (typeof part.isEnabled !== 'boolean') {
        part.isEnabled = true;
      }
      saveLocalDb();
      return res.json(part);
    })
  );

  app.delete(
    '/api/knowledge-parts/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deletePartOnSupabase(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const part = db.knowledgeParts.find((p) => p.id === req.params.id);
      if (!part)
        return res.status(404).json({ error: 'Không tìm thấy phần kiến thức.' });
      const hasQuestions = db.questions.some(
        (q) =>
          q.module === part.module &&
          q.category === part.category &&
          q.contentCode.toUpperCase() === part.code.toUpperCase()
      );
      if (hasQuestions) {
        return res.status(400).json({
          error:
            'Phần này vẫn còn câu hỏi. Vui lòng xóa hoặc chuyển câu hỏi trước khi xóa phần.',
        });
      }
      db.knowledgeParts = db.knowledgeParts.filter((p) => p.id !== part.id);
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  app.post(
    '/api/knowledge-parts/batch-readiness',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = (req.body ?? {}) as {
        module?: unknown;
        level?: unknown;
        category?: unknown;
        isEnabled?: unknown;
        virtualParts?: Array<{
          code?: unknown;
          title?: unknown;
          description?: unknown;
        }>;
      };
      const modCode = typeof body.module === 'string' ? body.module.trim() : '';
      const cleanCat =
        typeof body.category === 'string' ? body.category.trim().toUpperCase() : '';
      const cleanLevel =
        typeof body.level === 'string' && body.level.trim()
          ? body.level.trim().toUpperCase()
          : '';
      if (!modCode || !cleanCat || typeof body.isEnabled !== 'boolean') {
        return res.status(400).json({
          error:
            'Thiếu thông tin Mô-đun, Nhóm kiến thức hoặc trạng thái bật/tắt (isEnabled).',
        });
      }

      const virtualParts = Array.isArray(body.virtualParts)
        ? body.virtualParts
            .map((vp) => ({
              code: typeof vp?.code === 'string' ? vp.code.trim().toUpperCase() : '',
              title: typeof vp?.title === 'string' ? vp.title.trim() : undefined,
              description:
                typeof vp?.description === 'string' ? vp.description.trim() : undefined,
            }))
            .filter((vp) => Boolean(vp.code))
        : [];

      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await batchUpdatePartsReadinessOnSupabase(client, {
          module: modCode,
          level: cleanLevel || undefined,
          category: cleanCat,
          isEnabled: body.isEnabled,
          virtualParts,
        });
        return res.json(result);
      }

      const db = getLocalDb();
      const modMeta = db.modules.find((m) => m.code === modCode);
      const resolvedLevel =
        cleanLevel || modMeta?.level || modCode.toUpperCase();

      const categoryParts = db.knowledgeParts.filter(
        (p) =>
          p.module === modCode && p.category.trim().toUpperCase() === cleanCat
      );
      const existingCodes = new Set(
        categoryParts.map((p) => p.code.trim().toUpperCase())
      );

      // Materialize virtual parts passed in payload or implied by questions in local DB
      for (const vp of virtualParts) {
        if (existingCodes.has(vp.code)) continue;
        existingCodes.add(vp.code);
        const created: KnowledgePart = {
          id: makeId('part'),
          module: modCode,
          level: resolvedLevel,
          category: cleanCat,
          code: vp.code,
          title: vp.title || `Chuyên đề ${vp.code}`,
          description: vp.description || '',
          orderIndex: categoryParts.length + 1,
          isEnabled: body.isEnabled,
        };
        db.knowledgeParts.push(created);
        categoryParts.push(created);
      }

      for (const q of db.questions) {
        if (
          q.module !== modCode ||
          q.category.trim().toUpperCase() !== cleanCat
        ) {
          continue;
        }
        const code = (q.contentCode || `${cleanCat}1`).trim().toUpperCase();
        if (!code || existingCodes.has(code)) continue;
        existingCodes.add(code);
        const created: KnowledgePart = {
          id: makeId('part'),
          module: modCode,
          level: q.level || resolvedLevel,
          category: cleanCat,
          code,
          title: q.topic?.trim() || `Chuyên đề ${code}`,
          description: '',
          orderIndex: categoryParts.length + 1,
          isEnabled: body.isEnabled,
        };
        db.knowledgeParts.push(created);
        categoryParts.push(created);
      }

      for (const part of categoryParts) {
        part.isEnabled = body.isEnabled;
      }
      saveLocalDb();
      return res.json({
        ok: true,
        updatedCount: categoryParts.length,
        isEnabled: body.isEnabled,
        parts: categoryParts,
      });
    })
  );

  // --- Questions ---
  function ensureLocalQuestionParents(
    db: AdminDatabase,
    moduleCode: string,
    level: string,
    categoryCode: string,
    contentCode: string,
    topic: string
  ) {
    const cleanCat = categoryCode.trim().toUpperCase();
    const cleanPart = contentCode.trim().toUpperCase();
    if (!db.modules.some((m) => m.code === moduleCode)) {
      db.modules.push({
        id: makeId('mod'),
        code: moduleCode,
        level: level.trim().toUpperCase() || moduleCode.toUpperCase(),
        title: `Mô-đun ${level || moduleCode}`,
        description: '',
        orderIndex: db.modules.length + 1,
        isEnabled: true,
      });
    }
    if (
      !db.knowledgeCategories.some(
        (c) => c.module === moduleCode && c.code.toUpperCase() === cleanCat
      )
    ) {
      const siblings = db.knowledgeCategories.filter(
        (c) => c.module === moduleCode
      );
      db.knowledgeCategories.push({
        id: makeId('cat'),
        module: moduleCode,
        code: cleanCat,
        title: `Nhóm ${cleanCat}`,
        description: '',
        orderIndex: siblings.length + 1,
        isEnabled: true,
      });
    }
    if (
      !db.knowledgeParts.some(
        (p) =>
          p.module === moduleCode &&
          p.category.toUpperCase() === cleanCat &&
          p.code.toUpperCase() === cleanPart
      )
    ) {
      const siblings = db.knowledgeParts.filter(
        (p) =>
          p.module === moduleCode && p.category.toUpperCase() === cleanCat
      );
      db.knowledgeParts.push({
        id: makeId('part'),
        module: moduleCode,
        level: level.trim().toUpperCase() || moduleCode.toUpperCase(),
        category: cleanCat,
        code: cleanPart,
        title: topic.trim() || `Chuyên đề ${cleanPart}`,
        description: '',
        orderIndex: siblings.length + 1,
        isEnabled: true,
      });
    }
  }

  app.post(
    '/api/questions',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const q = req.body as Partial<Question>;
      const cleanPrompt = sanitizePromptContent(q.prompt);
      if (
        !extractPromptPlainText(cleanPrompt) ||
        !q.type ||
        !q.module ||
        !q.level ||
        !q.category ||
        !q.payload
      ) {
        return res.status(400).json({ error: 'Thiếu dữ liệu câu hỏi bắt buộc.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const created = await createQuestionOnSupabase(client, q);
        return res.status(201).json(created);
      }
      const db = getLocalDb();
      const cleanCategory = q.category.trim().toUpperCase();
      const contentCode = (q.contentCode || `${cleanCategory}1`)
        .trim()
        .toUpperCase();
      const matchedPart = db.knowledgeParts.find(
        (p) =>
          p.module === q.module &&
          p.category.trim().toUpperCase() === cleanCategory &&
          p.code.trim().toUpperCase() === contentCode
      );
      const topicText = (q.topic || matchedPart?.title || 'Tổng hợp').trim();
      ensureLocalQuestionParents(
        db,
        q.module,
        q.level,
        cleanCategory,
        contentCode,
        topicText
      );
      const topicOrder =
        typeof q.topicOrder === 'number' && q.topicOrder >= 1
          ? Math.round(q.topicOrder)
          : getNextTopicOrder(db.questions, q.module, cleanCategory, contentCode);
      const now = new Date().toISOString();
      const created: Question = {
        id: q.id || makeId('q'),
        module: q.module,
        level: q.level,
        category: cleanCategory,
        contentCode,
        topicOrder,
        topic: topicText,
        type: q.type,
        prompt: cleanPrompt,
        instruction:
          q.instruction?.trim() || getDefaultInstructionForQuestionType(q.type),
        payload: q.payload,
        explanation: sanitizeExplanationContent(q.explanation || ''),
        tips: q.tips?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };
      db.questions.push(created);
      saveLocalDb();
      return res.status(201).json(created);
    })
  );

  app.post(
    '/api/questions/reorder',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { updates } = req.body as {
        updates?: Array<{ id: string; topicOrder: number }>;
      };
      if (!Array.isArray(updates)) {
        return res.status(400).json({ error: 'Danh sách sắp xếp không hợp lệ.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await reorderQuestionsOnSupabaseServer(client, updates);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const map = new Map(updates.map((u) => [u.id, u.topicOrder]));
      for (const q of db.questions) {
        const nextOrder = map.get(q.id);
        if (typeof nextOrder === 'number') {
          q.topicOrder = nextOrder;
          q.updatedAt = new Date().toISOString();
        }
      }
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  app.put(
    '/api/questions/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updated = await updateQuestionOnSupabase(
          client,
          req.params.id,
          (req.body ?? {}) as Record<string, unknown>
        );
        return res.json(updated);
      }
      const db = getLocalDb();
      const idx = db.questions.findIndex((q) => q.id === req.params.id);
      if (idx === -1)
        return res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
      const existing = db.questions[idx];
      const nextCategory = String(req.body.category || existing.category)
        .trim()
        .toUpperCase();
      const nextContentCode = String(
        req.body.contentCode || existing.contentCode
      )
        .trim()
        .toUpperCase();
      const nextModule = String(req.body.module || existing.module);
      const nextLevel = String(req.body.level || existing.level);
      const nextType = (req.body.type || existing.type) as Question['type'];
      const matchedPart = db.knowledgeParts.find(
        (p) =>
          p.module === nextModule &&
          p.category.trim().toUpperCase() === nextCategory &&
          p.code.trim().toUpperCase() === nextContentCode
      );
      const nextTopic =
        String(req.body.topic || matchedPart?.title || existing.topic).trim() ||
        'Tổng hợp';
      ensureLocalQuestionParents(
        db,
        nextModule,
        nextLevel,
        nextCategory,
        nextContentCode,
        nextTopic
      );
      const { difficulty: _dropExistingDiff, ...cleanExisting } =
        existing as Question & { difficulty?: unknown };
      const { difficulty: _dropBodyDiff, ...cleanBody } = (req.body ??
        {}) as Record<string, unknown>;
      const updated: Question = {
        ...cleanExisting,
        ...cleanBody,
        id: existing.id,
        module: nextModule,
        level: nextLevel,
        category: nextCategory,
        contentCode: nextContentCode,
        topic: nextTopic,
        type: nextType,
        instruction:
          typeof req.body.instruction === 'string' && req.body.instruction.trim()
            ? req.body.instruction.trim()
            : getDefaultInstructionForQuestionType(nextType),
        topicOrder:
          typeof req.body.topicOrder === 'number' && req.body.topicOrder >= 1
            ? Math.round(req.body.topicOrder)
            : existing.topicOrder,
        prompt:
          typeof req.body.prompt === 'string' &&
          extractPromptPlainText(req.body.prompt)
            ? sanitizePromptContent(req.body.prompt)
            : sanitizePromptContent(existing.prompt),
        explanation:
          typeof req.body.explanation === 'string'
            ? sanitizeExplanationContent(req.body.explanation)
            : sanitizeExplanationContent(existing.explanation),
        tips: resolveUpdatedQuestionTips(cleanBody, existing.tips),
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
      db.questions[idx] = updated;
      saveLocalDb();
      return res.json(updated);
    })
  );

  app.delete(
    '/api/questions/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deleteQuestionOnSupabaseServer(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const qId = req.params.id;
      db.questions = db.questions.filter((q) => q.id !== qId);
      const now = new Date().toISOString();
      for (const set of db.questionSets) {
        if (set.questionIds.includes(qId)) {
          set.questionIds = set.questionIds.filter((id) => id !== qId);
          set.updatedAt = now;
        }
      }
      for (const cfg of db.classTaskConfigs) {
        for (const task of cfg.tasks) {
          task.questionIds = task.questionIds.filter((id) => id !== qId);
        }
      }
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  app.post(
    '/api/questions/batch-delete',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { ids } = (req.body ?? {}) as { ids?: unknown };
      if (!Array.isArray(ids)) {
        return res
          .status(400)
          .json({ error: 'Danh sách câu hỏi cần xóa không hợp lệ.' });
      }
      const idSet = new Set(ids.map((id) => String(id).trim()).filter(Boolean));
      if (idSet.size === 0) {
        return res.status(400).json({ error: 'Chưa chọn câu hỏi nào để xóa.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const deletedCount = await batchDeleteQuestionsOnSupabaseServer(
          client,
          Array.from(idSet)
        );
        return res.json({ ok: true, deletedCount });
      }
      const db = getLocalDb();
      const beforeCount = db.questions.length;
      db.questions = db.questions.filter((q) => !idSet.has(q.id));
      const deletedCount = beforeCount - db.questions.length;
      const now = new Date().toISOString();
      for (const set of db.questionSets) {
        const nextIds = set.questionIds.filter((id) => !idSet.has(id));
        if (nextIds.length !== set.questionIds.length) {
          set.questionIds = nextIds;
          set.updatedAt = now;
        }
      }
      for (const cfg of db.classTaskConfigs) {
        for (const task of cfg.tasks) {
          task.questionIds = task.questionIds.filter((id) => !idSet.has(id));
        }
      }
      saveLocalDb();
      return res.json({ ok: true, deletedCount });
    })
  );

  app.post(
    '/api/questions/parse-from-image',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = (req.body ?? {}) as {
        imageBase64DataUrl?: unknown;
        provider?: unknown;
        suggestAnswers?: unknown;
        hintType?: unknown;
        contextInfo?: {
          level?: unknown;
          category?: unknown;
          contentCode?: unknown;
        };
      };
      const imageBase64DataUrl =
        typeof body.imageBase64DataUrl === 'string'
          ? body.imageBase64DataUrl.trim()
          : '';
      if (!imageBase64DataUrl) {
        return res
          .status(400)
          .json({ error: 'Thiếu dữ liệu ảnh câu hỏi cần phân tích.' });
      }
      if (imageBase64DataUrl.length > 12_000_000) {
        return res.status(400).json({
          error:
            'Ảnh tải lên quá lớn. Vui lòng chọn ảnh có dung lượng nhỏ hơn 10 MB.',
        });
      }

      const provider = resolveQuestionAiProvider(body.provider);

      const validTypes = new Set<Question['type']>([
        'single',
        'multiple',
        'true_false',
        'matching',
        'matrix_choice',
        'hotspot',
      ]);
      const hintType =
        typeof body.hintType === 'string' &&
        validTypes.has(body.hintType as Question['type'])
          ? (body.hintType as Question['type'])
          : undefined;

      const contextInfo =
        body.contextInfo && typeof body.contextInfo === 'object'
          ? {
              level:
                typeof body.contextInfo.level === 'string'
                  ? body.contextInfo.level.trim()
                  : undefined,
              category:
                typeof body.contextInfo.category === 'string'
                  ? body.contextInfo.category.trim()
                  : undefined,
              contentCode:
                typeof body.contextInfo.contentCode === 'string'
                  ? body.contextInfo.contentCode.trim()
                  : undefined,
            }
          : undefined;

      try {
        const result = await parseQuestionFromImage({
          imageBase64DataUrl,
          provider,
          suggestAnswers: body.suggestAnswers !== false,
          hintType,
          contextInfo,
        });
        return res.json({
          ok: true,
          parsed: result.parsed,
          model: result.model,
          provider: result.provider ?? provider,
        });
      } catch (err) {
        if (err instanceof GeminiQuestionParseError) {
          return res.status(err.status).json({ error: err.message });
        }
        throw err;
      }
    })
  );

  // --- Question Sets ---
  app.post(
    '/api/question-sets',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<QuestionSet>;
      if (!body.title) {
        return res.status(400).json({ error: 'Thiếu tiêu đề bộ đề.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const created = await createQuestionSetOnSupabase(client, body);
        return res.status(201).json(created);
      }
      const db = getLocalDb();
      const now = new Date().toISOString();
      const created: QuestionSet = {
        id: body.id || makeId('set'),
        title: body.title.trim(),
        description: (body.description || '').trim(),
        level: body.level,
        category: body.category,
        contentCode: body.contentCode?.trim(),
        questionIds: Array.isArray(body.questionIds) ? body.questionIds : [],
        createdAt: now,
        updatedAt: now,
      };
      db.questionSets.unshift(created);
      saveLocalDb();
      return res.status(201).json(created);
    })
  );

  app.put(
    '/api/question-sets/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<QuestionSet>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const updated = await updateQuestionSetOnSupabase(
          client,
          req.params.id,
          body
        );
        return res.json(updated);
      }
      const db = getLocalDb();
      const idx = db.questionSets.findIndex((s) => s.id === req.params.id);
      if (idx === -1)
        return res.status(404).json({ error: 'Không tìm thấy bộ đề.' });
      const existing = db.questionSets[idx];
      const updated: QuestionSet = {
        ...existing,
        ...body,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
      db.questionSets[idx] = updated;
      saveLocalDb();
      return res.json(updated);
    })
  );

  app.delete(
    '/api/question-sets/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        await deleteQuestionSetOnSupabaseServer(client, req.params.id);
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      db.questionSets = db.questionSets.filter((s) => s.id !== req.params.id);
      saveLocalDb();
      return res.json({ ok: true });
    })
  );

  app.post(
    '/api/question-bank/import-remote',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const {
        modules,
        knowledgeCategories,
        knowledgeParts,
        questions,
        questionSets,
        mode,
      } = req.body as {
        modules?: IC3ModuleRecord[];
        knowledgeCategories?: KnowledgeCategoryRecord[];
        knowledgeParts?: KnowledgePart[];
        questions?: Question[];
        questionSets?: QuestionSet[];
        mode?: 'merge' | 'replace';
      };
      if (!Array.isArray(questions)) {
        return res
          .status(400)
          .json({ error: 'Danh sách câu hỏi không hợp lệ.' });
      }
      const effectiveMode: 'merge' | 'replace' =
        mode === 'merge' ? 'merge' : 'replace';
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const counts = await importQuestionBankToSupabase(
          client,
          {
            modules,
            knowledgeCategories,
            knowledgeParts,
            questions,
            questionSets,
          },
          effectiveMode
        );
        return res.json({ ok: true, counts });
      }
      const db = getLocalDb();
      if (effectiveMode === 'merge') {
        const merged = mergeQuestionBankImport(
          {
            modules: db.modules,
            knowledgeCategories: db.knowledgeCategories,
            knowledgeParts: db.knowledgeParts,
            questions: db.questions,
            questionSets: db.questionSets,
          },
          {
            modules: Array.isArray(modules) ? modules : [],
            knowledgeCategories: Array.isArray(knowledgeCategories)
              ? knowledgeCategories
              : [],
            knowledgeParts: Array.isArray(knowledgeParts) ? knowledgeParts : [],
            questions,
            questionSets: Array.isArray(questionSets) ? questionSets : [],
          },
          'merge'
        );
        db.modules = merged.modules;
        db.knowledgeCategories = merged.knowledgeCategories;
        db.knowledgeParts = merged.knowledgeParts;
        db.questions = merged.questions;
        db.questionSets = merged.questionSets;
      } else {
        if (Array.isArray(modules) && modules.length > 0) {
          db.modules = modules;
        }
        if (Array.isArray(knowledgeCategories) && knowledgeCategories.length > 0) {
          db.knowledgeCategories = knowledgeCategories;
        }
        if (Array.isArray(knowledgeParts)) {
          db.knowledgeParts = knowledgeParts;
        }
        db.questions = questions;
        if (Array.isArray(questionSets)) {
          db.questionSets = questionSets;
        }
      }
      saveLocalDb();
      return res.json({
        ok: true,
        counts: {
          modules: db.modules.length,
          knowledgeCategories: db.knowledgeCategories.length,
          knowledgeParts: db.knowledgeParts.length,
          questions: db.questions.length,
          questionSets: db.questionSets.length,
        },
      });
    })
  );

  // --- Class Task Configs (LV2 & Master) ---
  app.put(
    '/api/class-tasks/:classId',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { classId } = req.params;
      const body = req.body as Partial<ClassTaskConfig>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const config = await saveClassTaskConfigOnSupabase(
          client,
          classId,
          body
        );
        return res.json(config);
      }
      const db = getLocalDb();
      const cls = db.classes.find((c) => c.id === classId);
      if (!cls)
        return res.status(404).json({ error: 'Không tìm thấy lớp học.' });

      const normalizedTasks = (body.tasks ?? []).map((t, index) => ({
        ...t,
        id: t.id || makeId('task'),
        classId,
        orderIndex: index + 1,
        requiredAttempts: Math.max(1, Number(t.requiredAttempts ?? 1)),
        minScore: Math.max(0, Math.round(Number(t.minScore ?? 0))),
        estimatedMinutes: Math.max(1, Number(t.estimatedMinutes ?? 10)),
        questionIds: Array.isArray(t.questionIds) ? t.questionIds : [],
      }));

      const existingConfig = db.classTaskConfigs.find((c) => c.classId === classId);
      const existingById = new Map(
        (existingConfig?.tasks ?? []).map((t) => [t.id, t])
      );
      const hasKnowledgeCatalog =
        db.modules.length > 0 ||
        db.knowledgeCategories.length > 0 ||
        db.knowledgeParts.length > 0 ||
        db.questions.length > 0;
      if (hasKnowledgeCatalog) {
        for (const task of normalizedTasks) {
          const prevTask = existingById.get(task.id);
          const partChanged =
            !prevTask ||
            prevTask.level !== task.level ||
            prevTask.category !== task.category ||
            prevTask.contentCode !== task.contentCode;
          if (!partChanged) continue;
          const inactiveError = findInactiveTaskPartError(task, {
            modules: db.modules,
            knowledgeCategories: db.knowledgeCategories,
            knowledgeParts: db.knowledgeParts,
            questions: db.questions,
          });
          if (inactiveError) {
            return res.status(400).json({ error: inactiveError });
          }
        }
      }

      const config: ClassTaskConfig = {
        classId,
        assignmentTitle: (
          body.assignmentTitle || `Bài tập lớp ${cls.name}`
        ).trim(),
        teacherName: (body.teacherName || 'Giáo viên bộ môn').trim(),
        breakRewardMinutes: Math.max(0, Number(body.breakRewardMinutes ?? 10)),
        updatedAt: new Date().toISOString(),
        tasks: normalizedTasks,
      };

      const existingTitleById = new Map(
        (existingConfig?.tasks ?? []).map((t) => [t.id, t.title])
      );
      for (const sub of db.submissions) {
        if (!sub.taskTitle && existingTitleById.has(sub.taskId)) {
          sub.taskTitle = existingTitleById.get(sub.taskId)!;
        }
      }

      const idx = db.classTaskConfigs.findIndex((c) => c.classId === classId);
      if (idx === -1) {
        db.classTaskConfigs.push(config);
      } else {
        db.classTaskConfigs[idx] = config;
      }
      saveLocalDb();
      return res.json(config);
    })
  );

  // --- Submissions (LV2 & Master) ---
  app.post(
    '/api/submissions',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { studentId, taskId, correctCount, totalCount, durationSeconds } =
        req.body ?? {};
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const record = await createSubmissionOnSupabase(client, {
          studentId,
          taskId,
          correctCount,
          totalCount,
          durationSeconds,
        });
        return res.status(201).json(record);
      }
      const db = getLocalDb();
      const student = db.students.find((s) => s.id === studentId);
      if (!student)
        return res.status(404).json({ error: 'Không tìm thấy học sinh.' });
      const cls = db.classes.find((c) => c.id === student.classId);
      if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp.' });
      const taskCfg = db.classTaskConfigs.find((c) => c.classId === cls.id);
      const task = taskCfg?.tasks.find((t) => t.id === taskId);
      if (!taskCfg || !task) {
        return res.status(404).json({ error: 'Không tìm thấy nhiệm vụ lớp.' });
      }

      const total = Math.max(
        1,
        Number(totalCount ?? task.questionIds.length ?? 5)
      );
      const correct = Math.min(
        total,
        Math.max(0, Number(correctCount ?? 0))
      );
      const score = calculateIC3Score(correct, total);
      const prevAttempts = db.submissions.filter(
        (s) => s.studentId === student.id && s.taskId === task.id
      ).length;

      const record = {
        id: makeId('sub'),
        studentId: student.id,
        studentName: student.fullName,
        studentCode: student.studentCode,
        schoolId: cls.schoolId,
        classId: cls.id,
        taskId: task.id,
        taskTitle: task.title,
        score,
        correctCount: correct,
        totalCount: total,
        durationSeconds: Math.max(1, Number(durationSeconds ?? 90)),
        completedAt: new Date().toISOString(),
        attemptNumber: prevAttempts + 1,
        requiredAttempts: task.requiredAttempts,
        minScore: task.minScore,
        metMinScore: score >= task.minScore,
      };

      const wasAlreadyUnlocked = isStudentBreakUnlocked(
        taskCfg.tasks,
        db.submissions,
        student.id
      );

      db.submissions.unshift(record);

      const isNowUnlocked = isStudentBreakUnlocked(
        taskCfg.tasks,
        db.submissions,
        student.id
      );
      const existingBreakIdx = db.breakStates.findIndex(
        (b) => b.studentId === student.id
      );

      if (isNowUnlocked && (!wasAlreadyUnlocked || existingBreakIdx < 0)) {
        const nextBreak = computeBreakUnlockState(
          student.id,
          taskCfg.breakRewardMinutes * 60,
          Date.now()
        );
        if (existingBreakIdx >= 0) {
          db.breakStates[existingBreakIdx] = nextBreak;
        } else {
          db.breakStates.push(nextBreak);
        }
      }

      saveLocalDb();
      broadcastLocalLiveEvent();
      return res.status(201).json(record);
    })
  );

  app.delete(
    '/api/submissions/:id',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const submissionId = String(req.params.id ?? '').trim();
      if (!submissionId) {
        return res.status(400).json({ error: 'Thiếu ID lượt nộp bài cần xóa.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const deleted = await deleteSubmissionOnSupabase(client, submissionId);
        if (!deleted) {
          return res
            .status(404)
            .json({ error: 'Không tìm thấy lượt nộp bài cần xóa.' });
        }
        return res.json({ ok: true });
      }
      const db = getLocalDb();
      const { remaining, deletedCount } = removeSubmissionsByIds(db.submissions, [
        submissionId,
      ]);
      if (deletedCount === 0) {
        return res
          .status(404)
          .json({ error: 'Không tìm thấy lượt nộp bài cần xóa.' });
      }
      db.submissions = remaining;
      saveLocalDb();
      broadcastLocalLiveEvent();
      return res.json({ ok: true });
    })
  );

  app.post(
    '/api/submissions/batch-delete',
    requireRoles('teacher_lv2', 'master'),
    asyncHandler(async (req, res) => {
      const { ids } = (req.body ?? {}) as { ids?: unknown };
      if (!Array.isArray(ids)) {
        return res
          .status(400)
          .json({ error: 'Danh sách lượt nộp bài cần xóa không hợp lệ.' });
      }
      const cleanIds = normalizeSubmissionDeleteIds(ids);
      if (cleanIds.length === 0) {
        return res
          .status(400)
          .json({ error: 'Chưa chọn lượt nộp bài nào để xóa.' });
      }
      if (cleanIds.length > 1000) {
        return res
          .status(400)
          .json({ error: 'Chỉ hỗ trợ xóa tối đa 1000 lượt nộp bài mỗi lần.' });
      }
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const deletedCount = await batchDeleteSubmissionsOnSupabase(
          client,
          cleanIds
        );
        return res.json({ ok: true, deletedCount });
      }
      const db = getLocalDb();
      const { remaining, deletedCount } = removeSubmissionsByIds(
        db.submissions,
        cleanIds
      );
      db.submissions = remaining;
      saveLocalDb();
      broadcastLocalLiveEvent();
      return res.json({ ok: true, deletedCount });
    })
  );

  // --- Battle Configs & Rooms ---
  app.put(
    '/api/battle-configs/:classId',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { classId } = req.params;
      const body = req.body as Partial<ClassBattleConfig>;
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const config = await saveBattleConfigOnSupabase(client, classId, body);
        return res.json(config);
      }
      const db = getLocalDb();
      const cls = db.classes.find((c) => c.id === classId);
      if (!cls)
        return res.status(404).json({ error: 'Không tìm thấy lớp học.' });

      const selectedSet = body.questionSetId
        ? db.questionSets.find((qs) => qs.id === body.questionSetId)
        : undefined;

      const config: ClassBattleConfig = {
        classId,
        isEnabled: Boolean(body.isEnabled),
        title: (body.title || `Đấu trường IC3 — Lớp ${cls.name}`).trim(),
        questionSetId: selectedSet?.id ?? body.questionSetId ?? null,
        questionSetName:
          selectedSet?.title || body.questionSetName || 'Bộ đề tổng hợp',
        teacherName: (body.teacherName || 'Giáo viên điều phối').trim(),
        moduleFilter: body.moduleFilter || 'all',
        questionIds:
          selectedSet?.questionIds ??
          (Array.isArray(body.questionIds) ? body.questionIds : []),
        fastComboWindowSeconds: Math.max(
          5,
          Number(body.fastComboWindowSeconds ?? 15)
        ),
        topRewardCount: Math.max(1, Number(body.topRewardCount ?? 3)),
        breakRewardMinutes: Math.max(0, Number(body.breakRewardMinutes ?? 10)),
        timeLimitSeconds: Math.max(30, Number(body.timeLimitSeconds ?? 300)),
        updatedAt: new Date().toISOString(),
      };

      const idx = db.battleConfigs.findIndex((c) => c.classId === classId);
      if (idx === -1) {
        db.battleConfigs.push(config);
      } else {
        db.battleConfigs[idx] = config;
      }

      const lobbyRooms = db.battleRooms.filter(
        (r) => r.classId === classId && r.status === 'lobby'
      );
      for (const lobby of lobbyRooms) {
        lobby.configSnapshot = mergeBattleConfigPreservingMatchRound(
          config,
          lobby.configSnapshot
        );
        lobby.questionIds = config.questionIds;
      }

      saveLocalDb();
      broadcastLocalLiveEvent('battle');
      return res.json(config);
    })
  );

  app.post(
    '/api/battle-rooms/cleanup',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await cleanupExpiredBattleRoomsOnSupabase(client);
        return res.json(result);
      }
      const result = cleanupExpiredBattleRoomsLocal();
      if (result.savedSubmissionsCount > 0 || result.autoFinishedCount > 0) {
        broadcastLocalLiveEvent('activity');
      } else if (result.deletedCount > 0) {
        broadcastLocalLiveEvent('battle');
      }
      return res.json({
        deletedIds: result.deletedIds,
        deletedCount: result.deletedCount,
        autoFinishedIds: result.autoFinishedIds,
        autoFinishedCount: result.autoFinishedCount,
      });
    })
  );

  app.post(
    '/api/battle-rooms',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { classId } = req.body ?? {};
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const room = await createBattleRoomOnSupabase(client, String(classId));
        return res.status(201).json(room);
      }
      cleanupExpiredBattleRoomsLocal();
      const db = getLocalDb();
      const cfg = db.battleConfigs.find((c) => c.classId === classId);
      if (!cfg) {
        return res.status(400).json({
          error:
            'Vui lòng lưu cấu hình Thi đấu cho lớp trước khi mở phòng.',
        });
      }
      const existingLobby = findBlockingLobbyBattleRoom(db.battleRooms, classId);
      if (existingLobby) {
        return res.status(409).json({
          error:
            'Lớp đang có một phòng chờ chưa bắt đầu. Hãy bắt đầu trận đó trước khi tạo thêm phòng mới.',
        });
      }
      const now = new Date().toISOString();
      const roomId = makeId('room');
      const room: BattleRoomState = {
        id: roomId,
        classId,
        status: 'lobby',
        questionIds: cfg.questionIds,
        configSnapshot: cfg,
        participants: [],
        events: [],
        createdAt: now,
      };

      db.battleRooms.unshift(room);
      saveLocalDb();
      broadcastLocalLiveEvent('battle');
      return res.status(201).json(room);
    })
  );

  app.post(
    '/api/battle-rooms/:roomId/join',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { studentId } = req.body ?? {};
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const room = await joinBattleRoomOnSupabase(
          client,
          req.params.roomId,
          String(studentId ?? '')
        );
        return res.json(room);
      }
      const db = getLocalDb();
      const room = db.battleRooms.find((r) => r.id === req.params.roomId);
      if (!room) return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      const student = db.students.find((s) => s.id === studentId);
      if (!student)
        return res.status(404).json({ error: 'Không tìm thấy học sinh.' });
      if (room.participants.some((p) => p.studentId === student.id)) {
        return res.json(room);
      }
      const now = new Date().toISOString();
      room.participants.push({
        roomId: room.id,
        studentId: student.id,
        studentName: student.fullName,
        studentCode: student.studentCode,
        connected: true,
        answeredCount: 0,
        correctCount: 0,
        score: 0,
        durationSeconds: 0,
        finished: false,
        shieldCharges: 0,
        pendingCardChoices: 0,
        attacksUsed: 0,
        defensesUsed: 0,
        attacksBlocked: 0,
        activeDebuffs: [],
        currentPairCount: 0,
        currentPairElapsedSeconds: 0,
        joinedAt: now,
      });
      room.events.unshift({
        id: makeId('ev'),
        roomId: room.id,
        type: 'join',
        message: `${student.fullName} (${student.studentCode}) vừa tham gia phòng chờ.`,
        actorStudentId: student.id,
        actorStudentName: student.fullName,
        createdAt: now,
      });
      saveLocalDb();
      broadcastLocalLiveEvent('battle');
      return res.json(room);
    })
  );

  app.post(
    '/api/battle-rooms/:roomId/start',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const room = await startBattleRoomOnSupabase(client, req.params.roomId);
        return res.json(room);
      }
      const db = getLocalDb();
      const room = db.battleRooms.find((r) => r.id === req.params.roomId);
      if (!room) return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      if (room.participants.length === 0) {
        return res.status(400).json({
          error: 'Cần ít nhất 1 học sinh trong phòng chờ để bắt đầu.',
        });
      }
      const now = new Date();
      const endsAt = new Date(
        now.getTime() + room.configSnapshot.timeLimitSeconds * 1000
      );
      room.status = 'playing';
      room.startedAt = now.toISOString();
      room.endsAt = endsAt.toISOString();
      room.events.unshift({
        id: makeId('ev'),
        roomId: room.id,
        type: 'start',
        message: `Giáo viên đã phát lệnh BẮT ĐẦU trận đấu (${room.questionIds.length} câu hỏi, ${formatBattleTimeLimitMinutes(room.configSnapshot.timeLimitSeconds)}).`,
        createdAt: now.toISOString(),
      });
      saveLocalDb();
      broadcastLocalLiveEvent('battle');
      return res.json(room);
    })
  );

  app.post(
    '/api/battle-rooms/:roomId/simulate-step',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const room = await simulateBattleStepOnSupabase(
          client,
          req.params.roomId
        );
        return res.json(room);
      }
      const db = getLocalDb();
      const room = db.battleRooms.find((r) => r.id === req.params.roomId);
      if (!room) return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      if (room.status !== 'playing') {
        return res
          .status(400)
          .json({ error: 'Phòng đấu chưa ở trạng thái đang diễn ra.' });
      }

      const totalQuestions = Math.max(1, room.questionIds.length);
      const now = new Date();
      const debuffs: BattleDebuffType[] = ['blur', 'frost', 'reverse', 'shake'];

      for (const p of room.participants) {
        p.activeDebuffs = p.activeDebuffs.filter(
          (d) => new Date(d.expiresAt).getTime() > now.getTime()
        );
        if (p.finished) continue;

        const stepQuestions = Math.min(totalQuestions - p.answeredCount, 2);
        if (stepQuestions <= 0) {
          p.finished = true;
          p.finishedAt = now.toISOString();
          continue;
        }

        const elapsedDelta = Math.floor(Math.random() * 9) + 6;
        let gainedCorrect = 0;
        for (let i = 0; i < stepQuestions; i++) {
          if (Math.random() > 0.22) gainedCorrect++;
        }

        p.answeredCount += stepQuestions;
        p.correctCount += gainedCorrect;
        p.durationSeconds += elapsedDelta;
        p.score = calculateIC3Score(p.correctCount, totalQuestions);

        if (p.answeredCount >= totalQuestions) {
          p.finished = true;
          p.finishedAt = now.toISOString();
        }

        if (
          gainedCorrect === 2 &&
          elapsedDelta <= room.configSnapshot.fastComboWindowSeconds
        ) {
          const useDefense = p.shieldCharges === 0 && Math.random() < 0.45;
          if (useDefense || room.participants.length < 2) {
            p.shieldCharges += 2;
            p.defensesUsed += 1;
            room.events.unshift({
              id: makeId('ev'),
              roomId: room.id,
              type: 'defense',
              message: `${p.studentName} đạt Combo nhanh (${elapsedDelta}s) và kích hoạt Thẻ Phòng Thủ (+2 Khiên).`,
              actorStudentId: p.studentId,
              actorStudentName: p.studentName,
              createdAt: now.toISOString(),
            });
          } else {
            const opponents = room.participants.filter(
              (o) => o.studentId !== p.studentId && !o.finished
            );
            const target = opponents[Math.floor(Math.random() * opponents.length)];
            if (target) {
              const debuffType =
                debuffs[Math.floor(Math.random() * debuffs.length)];
              p.attacksUsed += 1;
              if (target.shieldCharges > 0) {
                target.shieldCharges -= 1;
                target.attacksBlocked += 1;
                room.events.unshift({
                  id: makeId('ev'),
                  roomId: room.id,
                  type: 'blocked',
                  message: `${p.studentName} tung thẻ [${debuffType}] vào ${target.studentName} nhưng bị Khiên chặn lại!`,
                  actorStudentId: p.studentId,
                  actorStudentName: p.studentName,
                  targetStudentId: target.studentId,
                  targetStudentName: target.studentName,
                  debuffType,
                  createdAt: now.toISOString(),
                });
              } else {
                target.activeDebuffs.push({
                  id: makeId('debuff'),
                  type: debuffType,
                  fromStudentName: p.studentName,
                  expiresAt: new Date(now.getTime() + 6000).toISOString(),
                });
                room.events.unshift({
                  id: makeId('ev'),
                  roomId: room.id,
                  type: 'attack',
                  message: `${p.studentName} tung thẻ [${debuffType}] gây nhiễu ${target.studentName} trong 6s!`,
                  actorStudentId: p.studentId,
                  actorStudentName: p.studentName,
                  targetStudentId: target.studentId,
                  targetStudentName: target.studentName,
                  debuffType,
                  createdAt: now.toISOString(),
                });
              }
            }
          }
        }
      }

      const evalResult = evaluateBattleRoomProgressLocal(
        db,
        room,
        now.getTime()
      );
      const didNotifyActivity =
        evalResult.didAutoFinish ||
        evalResult.earlyAwardedStudentIds.length > 0;

      room.events = room.events.slice(0, 40);
      saveLocalDb();
      broadcastLocalLiveEvent(didNotifyActivity ? 'activity' : 'battle');
      return res.json(room);
    })
  );

  app.post(
    '/api/battle-rooms/:roomId/evaluate',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await evaluateBattleRoomProgressOnSupabase(
          client,
          req.params.roomId
        );
        return res.json(result);
      }
      const db = getLocalDb();
      const room = db.battleRooms.find((r) => r.id === req.params.roomId);
      if (!room) return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      const result = evaluateBattleRoomProgressLocal(db, room);
      if (result.didAutoFinish || result.earlyAwardedStudentIds.length > 0) {
        saveLocalDb();
        broadcastLocalLiveEvent('activity');
      }
      return res.json(result);
    })
  );

  app.post(
    '/api/battle-rooms/:roomId/finish',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const room = await finishBattleRoomOnSupabase(client, req.params.roomId);
        return res.json(room);
      }
      const db = getLocalDb();
      const room = db.battleRooms.find((r) => r.id === req.params.roomId);
      if (!room) return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      const { didFinish } = finishBattleRoomLocal(db, room);
      if (didFinish) {
        saveLocalDb();
        broadcastLocalLiveEvent();
      }
      return res.json(room);
    })
  );

  app.post(
    '/api/battle-rooms/:roomId/reset',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const room = await resetBattleRoomOnSupabase(client, req.params.roomId);
        return res.json(room);
      }
      const db = getLocalDb();
      const room = db.battleRooms.find((r) => r.id === req.params.roomId);
      if (!room) return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      if (room.status !== 'lobby') {
        const existingLobby = findBlockingLobbyBattleRoom(
          db.battleRooms,
          room.classId,
          room.id
        );
        if (existingLobby) {
          return res.status(409).json({
            error:
              'Lớp đang có một phòng chờ khác chưa bắt đầu. Không thể đặt lại phòng này về Phòng chờ.',
          });
        }
      }
      const now = new Date().toISOString();
      const nextMatchRound = getNextBattleMatchRoundOnReset(
        room.status,
        room.configSnapshot
      );
      if (nextMatchRound !== (room.configSnapshot.matchRound ?? 1)) {
        room.configSnapshot = {
          ...room.configSnapshot,
          matchRound: nextMatchRound,
        };
      }
      room.status = 'lobby';
      room.startedAt = undefined;
      room.endsAt = undefined;
      room.finishedAt = undefined;
      room.rankedResults = undefined;
      for (const p of room.participants) {
        p.answeredCount = 0;
        p.correctCount = 0;
        p.score = 0;
        p.durationSeconds = 0;
        p.finished = false;
        p.finishedAt = undefined;
        p.shieldCharges = 0;
        p.pendingCardChoices = 0;
        p.attacksUsed = 0;
        p.defensesUsed = 0;
        p.attacksBlocked = 0;
        p.activeDebuffs = [];
        p.currentPairCount = 0;
        p.currentPairElapsedSeconds = 0;
      }
      room.events = [
        {
          id: makeId('ev'),
          roomId: room.id,
          type: 'join',
          message:
            nextMatchRound > 1
              ? `Phòng thi đấu đã được đặt lại về Phòng chờ cho lượt đấu thứ ${nextMatchRound} (kết quả lượt cũ vẫn giữ nguyên).`
              : 'Phòng thi đấu đã được giáo viên đặt lại về trạng thái Phòng chờ.',
          createdAt: now,
        },
      ];
      saveLocalDb();
      broadcastLocalLiveEvent('battle');
      return res.json(room);
    })
  );

  app.delete(
    '/api/battle-rooms/:roomId',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await deleteBattleRoomOnSupabase(client, req.params.roomId);
        return res.json(result);
      }
      const db = getLocalDb();
      const idx = db.battleRooms.findIndex((r) => r.id === req.params.roomId);
      if (idx === -1) {
        return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      }
      const room = db.battleRooms[idx];
      if (room.status !== 'lobby') {
        return res.status(409).json({
          error:
            'Chỉ có thể hủy/xóa phòng đang ở trạng thái Phòng chờ chưa bắt đầu.',
        });
      }
      db.battleRooms.splice(idx, 1);
      saveLocalDb();
      broadcastLocalLiveEvent('battle');
      return res.json({ ok: true, deletedId: room.id });
    })
  );

  app.delete(
    '/api/battle-rooms/:roomId/participants/:studentId',
    requireRoles('master'),
    asyncHandler(async (req, res) => {
      const { roomId, studentId } = req.params;
      const reason =
        req.query.reason === 'disconnected' ? 'disconnected' : 'manual';
      const { client } = resolveSupabaseFromRequest(req);
      if (client) {
        const result = await removeBattleParticipantFromLobbyOnSupabase(
          client,
          roomId,
          studentId,
          reason
        );
        return res.json(result);
      }
      const db = getLocalDb();
      const room = db.battleRooms.find((r) => r.id === roomId);
      if (!room) {
        return res.status(404).json({ error: 'Không tìm thấy phòng.' });
      }
      if (room.status !== 'lobby') {
        return res.status(409).json({
          error:
            'Chỉ có thể loại học sinh khỏi phòng đang ở trạng thái Phòng chờ chưa bắt đầu.',
        });
      }
      const pIdx = room.participants.findIndex((p) => p.studentId === studentId);
      if (pIdx === -1) {
        return res.json({ ok: true, roomId: room.id, studentId, removed: false });
      }
      const [removedParticipant] = room.participants.splice(pIdx, 1);
      room.events.unshift({
        id: makeId('ev'),
        roomId: room.id,
        type: 'join',
        message:
          reason === 'disconnected'
            ? `${removedParticipant.studentName} (${removedParticipant.studentCode}) đã mất kết nối và được tự động loại khỏi phòng chờ.`
            : `Giáo viên đã loại ${removedParticipant.studentName} (${removedParticipant.studentCode}) khỏi phòng chờ.`,
        actorStudentId: removedParticipant.studentId,
        actorStudentName: removedParticipant.studentName,
        createdAt: new Date().toISOString(),
      });
      room.events = room.events.slice(0, 40);
      saveLocalDb();
      broadcastLocalLiveEvent('battle');
      return res.json({ ok: true, roomId: room.id, studentId, removed: true });
    })
  );

  app.all('/api/*', (req, res) => {
    return res.status(404).json({
      error: `Không tìm thấy API endpoint: ${req.method} ${req.path}`,
    });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (res.headersSent) return;
      if (err instanceof SupabaseStoreError) {
        return res.status(err.status).json({ error: err.message });
      }
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 500;
      const isSyntaxErr =
        err instanceof SyntaxError ||
        (err as { type?: unknown })?.type === 'entity.parse.failed';
      const message = isSyntaxErr
        ? 'Dữ liệu gửi lên không đúng định dạng JSON.'
        : err instanceof Error && err.message
          ? err.message
          : 'Lỗi máy chủ không xác định.';
      return res
        .status(status >= 400 && status < 600 ? status : 500)
        .json({ error: message });
    }
  );

  return app;
}
