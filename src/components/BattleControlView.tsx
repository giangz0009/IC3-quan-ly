import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  History,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Square,
  Swords,
  Trash2,
  Trophy,
  UserMinus,
  X,
  Zap,
} from 'lucide-react';
import type { AdminDatabase, ClassBattleConfig } from '../types/ic3';
import { api, type SafeTeacher } from '../utils/api';
import {
  areAllBattleParticipantsFinished,
  BATTLE_DISCONNECT_KICK_GRACE_MS,
  battleMinutesToSeconds,
  buildBattlePresenceChannelName,
  buildBattleStandardBankLabel,
  buildBattleSubmissionId,
  extractOnlineStudentIdsFromPresenceState,
  findBlockingLobbyBattleRoom,
  findDisconnectedLobbyParticipants,
  findEarlyAwardEligibleParticipants,
  formatBattleTimeLimitMinutes,
  formatDuration,
  formatSubmissionDateTime,
  getActiveCategoriesForModuleInTasks,
  getActiveKnowledgePartsForTasks,
  getActiveModulesForTasks,
  getBattleMatchRound,
  getBattleSubmissionSnapshot,
  getCategoryAggregateQuestionsSorted,
  groupBattleSubmissionHistory,
  parseBattleStandardBankLabel,
  resolveBattleEarlyAwardEligibility,
  resolveBattleParticipantOnline,
  secondsToBattleMinutes,
} from '../utils/ic3Rules';
import { createBrowserSupabaseClient } from '../utils/supabaseClient';
import { ListSkeleton, TableSkeletonRows } from './TableSkeleton';

interface BattleControlViewProps {
  db: Omit<AdminDatabase, 'teachers'>;
  currentTeacher: SafeTeacher;
  loading?: boolean;
  realtimeConfig?: { configured: boolean; url: string; anonKey: string } | null;
  onRefresh: () => Promise<void>;
  onSilentRefresh?: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const BattleControlView: React.FC<BattleControlViewProps> = ({
  db,
  currentTeacher,
  loading = false,
  realtimeConfig = null,
  onRefresh,
  onSilentRefresh,
  onNotify,
}) => {
  const scopedClasses = db.classes;

  const [selectedSchoolId, setSelectedSchoolId] = useState(
    db.schools[0]?.id ?? scopedClasses[0]?.schoolId ?? ''
  );
  const [selectedClassId, setSelectedClassId] = useState(
    scopedClasses[0]?.id ?? ''
  );

  const effectiveSchoolId = db.schools.some((s) => s.id === selectedSchoolId)
    ? selectedSchoolId
    : db.schools[0]?.id ?? '';

  const schoolClasses = useMemo(
    () => scopedClasses.filter((c) => c.schoolId === effectiveSchoolId),
    [scopedClasses, effectiveSchoolId]
  );

  const effectiveClassId = schoolClasses.some((c) => c.id === selectedClassId)
    ? selectedClassId
    : schoolClasses[0]?.id ?? '';

  const battleHistory = useMemo(
    () =>
      groupBattleSubmissionHistory(
        effectiveClassId,
        db.submissions,
        db.students
      ),
    [effectiveClassId, db.submissions, db.students]
  );

  const [expandedHistoryTaskIds, setExpandedHistoryTaskIds] = useState<string[]>(
    []
  );

  const toggleHistoryExpand = (taskId: string) => {
    setExpandedHistoryTaskIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId]
    );
  };

  useEffect(() => {
    if (battleHistory.length > 0) {
      setExpandedHistoryTaskIds((prev) => {
        const valid = prev.filter((id) =>
          battleHistory.some((entry) => entry.taskId === id)
        );
        return valid.length > 0 ? valid : [battleHistory[0].taskId];
      });
    } else {
      setExpandedHistoryTaskIds([]);
    }
  }, [effectiveClassId, battleHistory]);

  const buildConfig = (classId: string): ClassBattleConfig => {
    const existing = db.battleConfigs.find((b) => b.classId === classId);
    if (existing) return { ...existing };
    const cls = db.classes.find((c) => c.id === classId);
    const defaultSet = db.questionSets[0];
    return {
      classId,
      isEnabled: false,
      title: `Đấu trường IC3 — Lớp ${cls?.name ?? ''}`,
      questionSetId: defaultSet?.id ?? null,
      questionSetName: defaultSet?.title ?? 'Bộ đề tổng hợp',
      teacherName: currentTeacher.fullName,
      moduleFilter: 'all',
      questionIds: defaultSet?.questionIds ?? [],
      fastComboWindowSeconds: 15,
      topRewardCount: 3,
      breakRewardMinutes: 10,
      timeLimitSeconds: 300,
      updatedAt: new Date().toISOString(),
    };
  };

  const knowledgeContext = useMemo(
    () => ({
      modules: db.modules,
      knowledgeCategories: db.knowledgeCategories,
      knowledgeParts: db.knowledgeParts,
      questions: db.questions,
    }),
    [db.modules, db.knowledgeCategories, db.knowledgeParts, db.questions]
  );

  const activeParts = useMemo(
    () => getActiveKnowledgePartsForTasks(knowledgeContext),
    [knowledgeContext]
  );

  const activeModules = useMemo(
    () => getActiveModulesForTasks(activeParts, db.modules),
    [activeParts, db.modules]
  );

  const [config, setConfig] = useState<ClassBattleConfig>(() =>
    buildConfig(effectiveClassId)
  );
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configDraft, setConfigDraft] = useState<ClassBattleConfig>(() =>
    buildConfig(effectiveClassId)
  );
  const [battleSourceMode, setBattleSourceMode] = useState<
    'default_bank' | 'question_set'
  >('default_bank');
  const [bankLevel, setBankLevel] = useState('');
  const [bankCategory, setBankCategory] = useState('');
  const [bankContentCode, setBankContentCode] = useState('');
  const [timeLimitMinutesInput, setTimeLimitMinutesInput] = useState<string>('5');
  const [busy, setBusy] = useState(false);
  const [joinStudentId, setJoinStudentId] = useState('');
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const cleanupTriggeredRoomIdsRef = React.useRef<Set<string>>(new Set());
  const [onlineStudentIds, setOnlineStudentIds] = useState<Set<string>>(
    () => new Set()
  );
  const seenInPresenceByRoomRef = React.useRef<Map<string, Set<string>>>(
    new Map()
  );
  const kickTimersRef = React.useRef<Map<string, number>>(new Map());
  const kickingKeysRef = React.useRef<Set<string>>(new Set());
  const evaluatedSignaturesRef = React.useRef<Set<string>>(new Set());

  function resolveBankSelectionFromConfig(cfg: ClassBattleConfig) {
    const parsed = parseBattleStandardBankLabel(cfg.questionSetName);
    const modByLevel = parsed
      ? activeModules.find(
          (m) => m.level.toUpperCase() === parsed.level.toUpperCase()
        )
      : undefined;
    const modByCode =
      !modByLevel && cfg.moduleFilter && cfg.moduleFilter !== 'all'
        ? activeModules.find((m) => m.code === cfg.moduleFilter)
        : undefined;
    const chosenMod = modByLevel ?? modByCode ?? activeModules[0];
    if (!chosenMod) {
      return { level: '', category: '', contentCode: '' };
    }
    const cats = getActiveCategoriesForModuleInTasks(
      chosenMod.code,
      activeParts,
      db.knowledgeCategories
    );
    const chosenCat =
      (parsed
        ? cats.find(
            (c) => c.code.toUpperCase() === parsed.category.toUpperCase()
          )
        : undefined) ?? cats[0];
    if (!chosenCat) {
      return { level: chosenMod.level, category: '', contentCode: '' };
    }
    const parts = activeParts.filter(
      (p) => p.module === chosenMod.code && p.category === chosenCat.code
    );
    const upperParsedCode = parsed?.contentCode.toUpperCase() ?? '';
    const chosenCode =
      upperParsedCode === 'TỔNG HỢP'
        ? 'TỔNG HỢP'
        : parts.some((p) => p.code.toUpperCase() === upperParsedCode)
          ? parts.find((p) => p.code.toUpperCase() === upperParsedCode)!.code
          : parts[0]?.code ?? 'TỔNG HỢP';
    return {
      level: chosenMod.level,
      category: chosenCat.code,
      contentCode: chosenCode,
    };
  }

  function resolveStandardBankQuestions(
    level: string,
    category: string,
    contentCode: string
  ): { questionIds: string[]; label: string; moduleCode: string } {
    const mod = activeModules.find(
      (m) => m.level.toUpperCase() === level.trim().toUpperCase()
    );
    if (!mod || !category.trim() || !contentCode.trim()) {
      return {
        questionIds: [],
        label: 'Bộ đề chuẩn (Chưa chọn chuyên đề)',
        moduleCode: 'all',
      };
    }
    const upperCat = category.trim().toUpperCase();
    const upperCode = contentCode.trim().toUpperCase();
    const matchedQuestions =
      upperCode === 'TỔNG HỢP'
        ? getCategoryAggregateQuestionsSorted({
            module: mod.code,
            category: upperCat,
            activeParts,
            questions: db.questions,
          })
        : db.questions
            .filter(
              (q) =>
                q.module === mod.code &&
                q.category.toUpperCase() === upperCat &&
                q.contentCode.toUpperCase() === upperCode
            )
            .sort((a, b) => a.topicOrder - b.topicOrder);

    return {
      questionIds: matchedQuestions.map((q) => q.id),
      label: buildBattleStandardBankLabel(mod.level, upperCat, upperCode),
      moduleCode: mod.code,
    };
  }

  useEffect(() => {
    const nextCfg = buildConfig(effectiveClassId);
    setConfig(nextCfg);
    if (!showConfigModal) {
      setConfigDraft(nextCfg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveClassId, db.battleConfigs]);

  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [showDeleteLobbyModal, setShowDeleteLobbyModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);

  useEffect(() => {
    setSelectedRoomId('');
    setShowDeleteLobbyModal(false);
    setShowResetModal(false);
  }, [effectiveClassId]);

  const classRooms = useMemo(
    () => db.battleRooms.filter((r) => r.classId === effectiveClassId),
    [db.battleRooms, effectiveClassId]
  );

  const blockingLobbyRoom = useMemo(
    () => findBlockingLobbyBattleRoom(classRooms, effectiveClassId),
    [classRooms, effectiveClassId]
  );

  const activeRoom =
    classRooms.find((r) => r.id === selectedRoomId) ??
    classRooms.find((r) => r.status === 'playing' || r.status === 'lobby') ??
    classRooms[0] ??
    null;

  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'playing' || !activeRoom.endsAt) {
      return;
    }
    const endsMs = Date.parse(activeRoom.endsAt);
    if (Number.isNaN(endsMs)) return;

    setNowTickMs(Date.now());
    const timer = window.setInterval(() => {
      const currentMs = Date.now();
      setNowTickMs(currentMs);
      if (
        currentMs >= endsMs &&
        !cleanupTriggeredRoomIdsRef.current.has(activeRoom.id)
      ) {
        cleanupTriggeredRoomIdsRef.current.add(activeRoom.id);
        api
          .cleanupExpiredBattleRooms()
          .then(() => onRefresh())
          .then(() => {
            onNotify(
              'Trận đấu đã hết giờ — hệ thống đã tự kết thúc, lưu kết quả và trao thưởng Top X (giữ bảng vinh danh 1 ngày).'
            );
          })
          .catch(() => {
            cleanupTriggeredRoomIdsRef.current.delete(activeRoom.id);
          });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeRoom, onRefresh, onNotify]);

  const activeRoomId = activeRoom?.id ?? '';
  const activeRoomStatus = activeRoom?.status ?? '';
  const activeRoomParticipants = activeRoom?.participants;
  const rtConfigured = Boolean(
    realtimeConfig?.configured && realtimeConfig.url && realtimeConfig.anonKey
  );
  const rtUrl = realtimeConfig?.url ?? '';
  const rtAnonKey = realtimeConfig?.anonKey ?? '';

  // Subscribe to Supabase Realtime Presence channel for the currently open room
  useEffect(() => {
    setOnlineStudentIds(new Set());
    for (const timerId of kickTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    kickTimersRef.current.clear();

    if (!activeRoomId || !rtConfigured || !rtUrl || !rtAnonKey) {
      return;
    }

    const sbClient = createBrowserSupabaseClient({
      url: rtUrl,
      anonKey: rtAnonKey,
    });
    if (!sbClient) return;

    const channel = sbClient
      .channel(buildBattlePresenceChannelName(activeRoomId))
      .on('presence', { event: 'sync' }, () => {
        const nextOnline = extractOnlineStudentIdsFromPresenceState(
          channel.presenceState() as Record<string, unknown>
        );
        let seenSet = seenInPresenceByRoomRef.current.get(activeRoomId);
        if (!seenSet) {
          seenSet = new Set<string>();
          seenInPresenceByRoomRef.current.set(activeRoomId, seenSet);
        }
        for (const studentId of nextOnline) {
          seenSet.add(studentId);
        }
        setOnlineStudentIds(nextOnline);
      });

    channel.subscribe();

    return () => {
      void sbClient.removeChannel(channel);
    };
  }, [activeRoomId, rtConfigured, rtUrl, rtAnonKey]);

  // Auto-kick disconnected participants strictly while room is in `lobby`
  useEffect(() => {
    const clearAllTimers = () => {
      for (const timerId of kickTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      kickTimersRef.current.clear();
    };

    if (!activeRoomId || activeRoomStatus !== 'lobby' || !activeRoomParticipants) {
      clearAllTimers();
      return;
    }

    const seenSet =
      seenInPresenceByRoomRef.current.get(activeRoomId) ?? new Set<string>();
    const refreshAfterKick = () => {
      if (onSilentRefresh) {
        return onSilentRefresh();
      }
      return onRefresh();
    };

    const executeDisconnectKick = (studentId: string, studentName: string) => {
      const kickKey = `${activeRoomId}:${studentId}`;
      if (kickingKeysRef.current.has(kickKey)) return;
      kickingKeysRef.current.add(kickKey);
      api
        .removeBattleParticipant(activeRoomId, studentId, 'disconnected')
        .then(async (res) => {
          await refreshAfterKick();
          if (res.removed) {
            onNotify(
              `Đã tự động loại ${studentName} khỏi phòng chờ do mất kết nối.`
            );
          }
        })
        .catch(() => {
          // Bỏ qua lỗi thoáng qua; lần đồng bộ tiếp theo sẽ thử lại nếu vẫn mất kết nối
        })
        .finally(() => {
          kickingKeysRef.current.delete(kickKey);
          kickTimersRef.current.delete(kickKey);
        });
    };

    const disconnectedList = findDisconnectedLobbyParticipants(
      activeRoomStatus,
      activeRoomParticipants,
      {
        onlineStudentIds,
        seenInPresenceIds: seenSet,
      }
    );
    const disconnectedKeySet = new Set(
      disconnectedList.map((p) => `${activeRoomId}:${p.studentId}`)
    );

    // Cancel pending grace timers for students who reconnected or left already
    for (const [kickKey, timerId] of kickTimersRef.current.entries()) {
      if (!disconnectedKeySet.has(kickKey)) {
        window.clearTimeout(timerId);
        kickTimersRef.current.delete(kickKey);
      }
    }

    for (const p of disconnectedList) {
      const kickKey = `${activeRoomId}:${p.studentId}`;
      if (kickingKeysRef.current.has(kickKey)) continue;

      if (!p.connected) {
        // Explicit offline flag in DB -> remove immediately
        const pendingTimer = kickTimersRef.current.get(kickKey);
        if (pendingTimer !== undefined) {
          window.clearTimeout(pendingTimer);
          kickTimersRef.current.delete(kickKey);
        }
        executeDisconnectKick(p.studentId, p.studentName);
      } else if (!kickTimersRef.current.has(kickKey)) {
        // Disappeared from Presence -> wait grace window (avoids kicking on F5 reload)
        const timerId = window.setTimeout(() => {
          kickTimersRef.current.delete(kickKey);
          executeDisconnectKick(p.studentId, p.studentName);
        }, BATTLE_DISCONNECT_KICK_GRACE_MS);
        kickTimersRef.current.set(kickKey, timerId);
      }
    }
  }, [
    activeRoomId,
    activeRoomStatus,
    activeRoomParticipants,
    onlineStudentIds,
    onRefresh,
    onSilentRefresh,
    onNotify,
  ]);

  useEffect(() => {
    const timersRef = kickTimersRef;
    return () => {
      for (const timerId of timersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      timersRef.current.clear();
    };
  }, []);

  const earlyAwardedStudentIds = useMemo(() => {
    const awarded = new Set<string>();
    if (!activeRoom) return awarded;
    const matchRound = getBattleMatchRound(activeRoom.configSnapshot);
    const idToStudent = new Map(
      activeRoom.participants.map((p) => [
        buildBattleSubmissionId(activeRoom.id, p.studentId, matchRound),
        p.studentId,
      ])
    );
    for (const sub of db.submissions) {
      const studentId = idToStudent.get(sub.id);
      if (!studentId) continue;
      const snap = getBattleSubmissionSnapshot(sub);
      if (snap && (snap.earlyAwarded === true || snap.rewardedBreakMinutes > 0)) {
        awarded.add(studentId);
      }
    }
    return awarded;
  }, [activeRoom, db.submissions]);

  // Auto-evaluate active playing rooms when a participant finishes with max score in Top X
  // or when the last participant finishes (auto-publishes results without teacher clicking Finish).
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'playing') return;
    if (activeRoom.participants.length === 0) return;

    const allDone = areAllBattleParticipantsFinished(activeRoom.participants);
    const eligibleEarly = allDone
      ? []
      : findEarlyAwardEligibleParticipants(activeRoom, earlyAwardedStudentIds);

    if (!allDone && eligibleEarly.length === 0) return;

    const sig = allDone
      ? `${activeRoom.id}:all-finished:${activeRoom.participants.length}`
      : `${activeRoom.id}:early:${eligibleEarly.map((e) => e.participant.studentId).sort().join(',')}`;

    if (evaluatedSignaturesRef.current.has(sig)) return;
    evaluatedSignaturesRef.current.add(sig);

    const refreshAfterEval = () => {
      if (onSilentRefresh) return onSilentRefresh();
      return onRefresh();
    };

    api
      .evaluateBattleRoom(activeRoom.id)
      .then(async (res) => {
        await refreshAfterEval();
        if (res.didAutoFinish) {
          onNotify(
            'Toàn bộ học sinh đã hoàn thành — hệ thống đã tự động công bố kết quả và trao thưởng Top X.'
          );
        } else if (res.earlyAwardedStudentIds.length > 0) {
          onNotify(
            'Đã tự động công bố kết quả sớm và cộng thưởng giờ giải lao cho học sinh đạt điểm tối đa trong Top X.'
          );
        }
      })
      .catch(() => {
        evaluatedSignaturesRef.current.delete(sig);
      });
  }, [activeRoom, earlyAwardedStudentIds, onRefresh, onSilentRefresh, onNotify]);

  const classStudents = useMemo(
    () => db.students.filter((s) => s.classId === effectiveClassId),
    [db.students, effectiveClassId]
  );

  const availableToJoin = useMemo(() => {
    if (!activeRoom) return [];
    const inRoom = new Set(activeRoom.participants.map((p) => p.studentId));
    return classStudents.filter((s) => !inRoom.has(s.id));
  }, [activeRoom, classStudents]);

  async function saveBattleConfig(nextCfg: ClassBattleConfig, msg: string) {
    setBusy(true);
    try {
      await api.saveBattleConfig(effectiveClassId, nextCfg);
      setConfig(nextCfg);
      await onRefresh();
      onNotify(msg);
      return true;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu cấu hình thi đấu.', true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openEditConfigModal() {
    const draft = { ...config };
    setConfigDraft(draft);
    setTimeLimitMinutesInput(String(secondsToBattleMinutes(draft.timeLimitSeconds)));

    const isStandardLabel = parseBattleStandardBankLabel(draft.questionSetName) !== null;
    const hasValidCustomSet =
      Boolean(draft.questionSetId) &&
      db.questionSets.some((s) => s.id === draft.questionSetId);

    const initialMode: 'default_bank' | 'question_set' =
      hasValidCustomSet && !isStandardLabel
        ? 'question_set'
        : activeModules.length > 0
          ? 'default_bank'
          : 'question_set';

    setBattleSourceMode(initialMode);
    const bankSel = resolveBankSelectionFromConfig(draft);
    setBankLevel(bankSel.level);
    setBankCategory(bankSel.category);
    setBankContentCode(bankSel.contentCode);
    setShowConfigModal(true);
  }

  async function handleSaveConfigModal(e: React.FormEvent) {
    e.preventDefault();
    const parsedMinutes = Number(timeLimitMinutesInput);
    const nextTimeLimitSeconds = battleMinutesToSeconds(parsedMinutes);

    let nextDraft: ClassBattleConfig = {
      ...configDraft,
      timeLimitSeconds: nextTimeLimitSeconds,
    };

    if (battleSourceMode === 'default_bank') {
      const resolved = resolveStandardBankQuestions(
        bankLevel,
        bankCategory,
        bankContentCode
      );
      nextDraft = {
        ...nextDraft,
        questionSetId: null,
        questionSetName: resolved.label,
        moduleFilter: resolved.moduleCode,
        questionIds: resolved.questionIds,
      };
    } else {
      const selectedSet =
        db.questionSets.find((s) => s.id === configDraft.questionSetId) ??
        db.questionSets[0];
      nextDraft = {
        ...nextDraft,
        questionSetId: selectedSet?.id ?? null,
        questionSetName: selectedSet?.title ?? '',
        moduleFilter: 'all',
        questionIds: selectedSet?.questionIds ?? [],
      };
    }

    const ok = await saveBattleConfig(nextDraft, 'Đã lưu luật thi đấu cho lớp.');
    if (ok) {
      setShowConfigModal(false);
    }
  }

  async function handleToggleEnabled() {
    const next = { ...config, isEnabled: !config.isEnabled };
    setConfig(next);
    await saveBattleConfig(
      next,
      next.isEnabled
        ? 'Đã BẬT nút Thi đấu trên giao diện học sinh của lớp.'
        : 'Đã TẮT (khóa) nút Thi đấu của lớp.'
    );
  }

  async function handleCreateRoom() {
    if (blockingLobbyRoom) {
      setSelectedRoomId(blockingLobbyRoom.id);
      onNotify(
        'Lớp đang có một phòng chờ chưa bắt đầu. Hãy bắt đầu trận đó trước khi tạo thêm phòng mới.',
        true
      );
      return;
    }
    setBusy(true);
    try {
      const created = await api.createBattleRoom(effectiveClassId);
      setSelectedRoomId(created.id);
      await onRefresh();
      onNotify('Đã mở Phòng chờ Thi đấu mới cho lớp.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tạo phòng.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleStartRoom() {
    if (!activeRoom) return;
    setBusy(true);
    try {
      await api.startBattleRoom(activeRoom.id);
      await onRefresh();
      onNotify('Trận đấu đã BẮT ĐẦU!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể bắt đầu trận.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateStep() {
    if (!activeRoom) return;
    setBusy(true);
    try {
      await api.simulateBattleStep(activeRoom.id);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi mô phỏng.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleFinishRoom() {
    if (!activeRoom) return;
    setBusy(true);
    try {
      await api.finishBattleRoom(activeRoom.id);
      await onRefresh();
      onNotify(
        'Đã kết thúc trận đấu, lưu kết quả vào Lịch sử Nộp bài và cộng phút giải lao cho Top xếp hạng.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể kết thúc trận.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmResetRoom() {
    if (!activeRoom) return;
    setBusy(true);
    try {
      const updated = await api.resetBattleRoom(activeRoom.id);
      setShowResetModal(false);
      await onRefresh();
      const roundNum = updated.configSnapshot.matchRound ?? 1;
      onNotify(
        activeRoom.status === 'finished' && roundNum > 1
          ? `Đã đặt lại phòng về Phòng chờ cho Lượt ${roundNum} (kết quả lượt cũ vẫn được giữ nguyên).`
          : 'Đã đặt lại phòng về trạng thái Phòng chờ.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể đặt lại phòng.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeleteLobby() {
    if (!activeRoom || activeRoom.status !== 'lobby') return;
    setBusy(true);
    try {
      await api.deleteBattleRoom(activeRoom.id);
      setShowDeleteLobbyModal(false);
      setSelectedRoomId('');
      await onRefresh();
      onNotify('Đã hủy phòng chờ thi đấu. Bạn có thể tạo phòng mới bất cứ lúc nào.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể hủy phòng chờ.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinStudent() {
    if (!activeRoom || !joinStudentId) return;
    setBusy(true);
    try {
      await api.joinBattleRoom(activeRoom.id, joinStudentId);
      await onRefresh();
      setJoinStudentId('');
      onNotify('Đã đưa học sinh vào phòng chờ.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi thêm học sinh.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveParticipant(studentId: string, studentName: string) {
    if (!activeRoom || activeRoom.status !== 'lobby') return;
    setBusy(true);
    try {
      await api.removeBattleParticipant(activeRoom.id, studentId, 'manual');
      await onRefresh();
      onNotify(`Đã loại ${studentName} khỏi phòng chờ.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể loại học sinh khỏi phòng chờ.',
        true
      );
    } finally {
      setBusy(false);
    }
  }

  const sortedParticipants = useMemo(() => {
    if (!activeRoom) return [];
    return [...activeRoom.participants].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.durationSeconds - b.durationSeconds;
    });
  }, [activeRoom]);

  return (
    <div className="space-y-6">
      {/* Top Bar: School -> Class Selector & Master Enable Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="battle-school-select"
              className="text-sm font-medium whitespace-nowrap"
            >
              Chọn trường:
            </label>
            <select
              id="battle-school-select"
              data-testid="battle-school-select"
              value={effectiveSchoolId}
              disabled={db.schools.length === 0}
              onChange={(e) => {
                const nextSchoolId = e.target.value;
                setSelectedSchoolId(nextSchoolId);
                const firstClassInSchool = scopedClasses.find(
                  (c) => c.schoolId === nextSchoolId
                );
                setSelectedClassId(firstClassInSchool?.id ?? '');
              }}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium disabled:opacity-50"
            >
              {db.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              {db.schools.length === 0 && (
                <option value="">Chưa có trường học</option>
              )}
            </select>
          </div>

          <span
            aria-hidden="true"
            className="text-slate-400 dark:text-slate-500 text-sm hidden sm:inline"
          >
            ›
          </span>

          <div className="flex items-center gap-2">
            <label
              htmlFor="battle-class-select"
              className="text-sm font-medium whitespace-nowrap"
            >
              Chọn lớp:
            </label>
            <select
              id="battle-class-select"
              data-testid="battle-class-select"
              value={effectiveClassId}
              disabled={schoolClasses.length === 0}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium disabled:opacity-50"
            >
              {schoolClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  Lớp {c.name} ({c.grade})
                </option>
              ))}
              {schoolClasses.length === 0 && (
                <option value="">Trường chưa có lớp</option>
              )}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={busy || !effectiveClassId}
            onClick={handleToggleEnabled}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              config.isEnabled
                ? 'border-amber-500 bg-amber-500 text-slate-950 hover:bg-amber-400'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Swords className="w-3.5 h-3.5" />
            <span>
              {config.isEnabled
                ? 'Nút Thi đấu Học sinh: ĐANG BẬT'
                : 'Nút Thi đấu Học sinh: ĐANG KHÓA'}
            </span>
          </button>

          <button
            type="button"
            data-testid="battle-create-room-btn"
            disabled={busy || !effectiveClassId || Boolean(blockingLobbyRoom)}
            title={
              blockingLobbyRoom
                ? 'Lớp đang có một phòng chờ chưa bắt đầu. Hãy bắt đầu trận đó trước khi tạo thêm phòng mới.'
                : 'Mở phòng chờ thi đấu mới'
            }
            onClick={handleCreateRoom}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo Phòng mới</span>
          </button>
        </div>
      </div>

      {blockingLobbyRoom && (
        <div
          data-testid="battle-lobby-lock-hint"
          className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            Lớp đang có phòng chờ <strong>{blockingLobbyRoom.configSnapshot.title}</strong> chưa bắt đầu — không thể tạo thêm phòng mới. Khi phòng này bắt đầu thi đấu, bạn có thể tạo thêm phòng khác.
          </span>
          {activeRoom?.id !== blockingLobbyRoom.id && (
            <button
              type="button"
              onClick={() => setSelectedRoomId(blockingLobbyRoom.id)}
              className="font-semibold underline underline-offset-2 hover:text-amber-950 dark:hover:text-amber-100 whitespace-nowrap cursor-pointer"
            >
              Chuyển tới phòng chờ
            </button>
          )}
        </div>
      )}

      {/* Battle Config Summary Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Cấu hình Luật & Bộ đề Thi đấu
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chế độ làm bài: <strong className="text-slate-700 dark:text-slate-200">Thi thử (Exam)</strong>. Kết quả tự động lưu vào <strong>Chi tiết Lịch sử Nộp bài</strong> (và tính vào <strong>Điểm &amp; Xếp loại</strong> khi dùng <strong>Bộ đề chuẩn</strong>).
            </p>
          </div>
          <button
            type="button"
            disabled={busy || !effectiveClassId}
            onClick={openEditConfigModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Chỉnh sửa Cấu hình</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Tên giải đấu lớp</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
              {config.title}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Bộ đề thi đấu</div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
              {config.questionSetName || 'Bộ đề tổng hợp'}{' '}
              <span className="font-mono text-xs text-slate-500">
                ({config.questionIds.length} câu)
              </span>
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Giáo viên tổ chức</div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
              {config.teacherName}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Chế độ &amp; Thông số trận</div>
            <div className="text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
              Thi thử · {formatBattleTimeLimitMinutes(config.timeLimitSeconds)} · Combo{' '}
              {config.fastComboWindowSeconds}s · Top {config.topRewardCount} (+
              {config.breakRewardMinutes}p)
            </div>
          </div>
        </div>
      </section>

      {/* Room Switcher when multiple rooms exist in the class */}
      {classRooms.length > 1 && (
        <div
          data-testid="battle-room-switcher"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2"
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 px-1.5 whitespace-nowrap">
            Phòng trong lớp ({classRooms.length}):
          </span>
          {classRooms.map((room, idx) => {
            const isSelected = activeRoom?.id === room.id;
            const remainingSec =
              room.status === 'playing' && room.endsAt
                ? Math.max(0, Math.ceil((Date.parse(room.endsAt) - nowTickMs) / 1000))
                : null;
            return (
              <button
                key={room.id}
                type="button"
                data-testid="battle-room-switcher-item"
                onClick={() => setSelectedRoomId(room.id)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-200 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    room.status === 'playing'
                      ? 'bg-emerald-500'
                      : room.status === 'lobby'
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
                  }`}
                />
                <span className="truncate max-w-[160px]">
                  {room.configSnapshot.title || `Phòng #${classRooms.length - idx}`}
                </span>
                <span className="text-[11px] font-mono tabular-nums opacity-75">
                  {room.status === 'lobby'
                    ? 'Chờ'
                    : room.status === 'playing'
                    ? remainingSec !== null
                      ? formatDuration(remainingSec)
                      : 'Đang đấu'
                    : 'Xong'}
                  {' · '}
                  {room.participants.length} HS
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Live Room Monitor */}
      {activeRoom ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Trạng thái phòng:{' '}
                  <strong
                    className={
                      activeRoom.status === 'playing'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : activeRoom.status === 'lobby'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }
                  >
                    {activeRoom.status === 'lobby'
                      ? 'Phòng chờ (Lobby)'
                      : activeRoom.status === 'playing'
                      ? 'Đang thi đấu (Playing)'
                      : 'Đã kết thúc (Finished)'}
                  </strong>
                  {' · '}
                  <span className="font-mono tabular-nums">
                    {activeRoom.questionIds.length} câu hỏi
                  </span>
                  {activeRoom.status === 'playing' && activeRoom.endsAt && (() => {
                    const remainingSec = Math.max(
                      0,
                      Math.ceil((Date.parse(activeRoom.endsAt) - nowTickMs) / 1000)
                    );
                    return (
                      <>
                        {' · '}
                        <span
                          data-testid="battle-room-countdown"
                          className={`font-mono tabular-nums font-semibold ${
                            remainingSec <= 30
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          Còn {formatDuration(remainingSec)}
                        </span>
                      </>
                    );
                  })()}
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {activeRoom.configSnapshot.title}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeRoom.status === 'lobby' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartRoom}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Bắt đầu Trận đấu</span>
                  </button>
                )}
                {activeRoom.status === 'playing' && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSimulateStep}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Mô phỏng lượt trả lời</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleFinishRoom}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-700 text-white hover:opacity-90 cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Kết thúc & Trao giải</span>
                    </button>
                  </>
                )}
                {activeRoom.status === 'lobby' && (
                  <button
                    type="button"
                    data-testid="battle-delete-lobby-btn"
                    disabled={busy}
                    onClick={() => setShowDeleteLobbyModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/70 text-red-700 dark:text-red-300 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hủy phòng chờ</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="battle-reset-room-btn"
                  disabled={
                    busy ||
                    (activeRoom.status !== 'lobby' && Boolean(blockingLobbyRoom))
                  }
                  title={
                    activeRoom.status !== 'lobby' && blockingLobbyRoom
                      ? 'Lớp đang có một phòng chờ khác chưa bắt đầu. Không thể đặt lại phòng này về Phòng chờ.'
                      : 'Đặt lại phòng về trạng thái Phòng chờ'
                  }
                  onClick={() => setShowResetModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {activeRoom.status === 'lobby' && availableToJoin.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Chọn học sinh vào phòng chờ"
                  value={joinStudentId}
                  onChange={(e) => setJoinStudentId(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">-- Thêm học sinh vào phòng chờ --</option>
                  {availableToJoin.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.studentCode})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!joinStudentId || busy}
                  onClick={handleJoinStudent}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  Vào phòng
                </button>
              </div>
            )}

            {/* Finished Podium */}
            {activeRoom.status === 'finished' && activeRoom.rankedResults && (
              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-300">
                  <Trophy className="w-4 h-4" />
                  <span>Bảng Vinh Danh Kết Quả Chung Cuộc</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {activeRoom.rankedResults.slice(0, 3).map((r) => (
                    <div
                      key={r.studentId}
                      className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800"
                    >
                      <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                        Hạng #{r.rank}
                        {r.rewardedBreakMinutes > 0
                          ? ` · +${r.rewardedBreakMinutes}p giải lao`
                          : ''}
                      </div>
                      <div className="text-sm font-semibold mt-0.5">{r.studentName}</div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                        {r.score} điểm · {formatDuration(r.durationSeconds)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Ranking Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-3 font-medium">Hạng</th>
                    <th className="py-2 pr-3 font-medium">Học sinh</th>
                    <th className="py-2 pr-3 font-medium">Tiến độ</th>
                    <th className="py-2 pr-3 font-medium">Điểm</th>
                    <th className="py-2 pr-3 font-medium">Thời gian</th>
                    <th className="py-2 font-medium text-right">Kỹ năng & Hiệu ứng</th>
                  </tr>
                </thead>
                {loading ? (
                  <TableSkeletonRows
                    rows={5}
                    ariaLabel="Đang tải bảng xếp hạng phòng thi đấu..."
                    columns={[
                      { variant: 'mono', widths: ['w-8', 'w-10'], cellClassName: 'py-2 pr-3' },
                      { variant: 'twoLine', widths: ['w-32', 'w-40', 'w-36'], cellClassName: 'py-2 pr-3' },
                      { variant: 'mono', widths: ['w-20', 'w-24'], cellClassName: 'py-2 pr-3' },
                      { variant: 'mono', widths: ['w-12', 'w-14'], cellClassName: 'py-2 pr-3' },
                      { variant: 'mono', widths: ['w-14', 'w-16'], cellClassName: 'py-2 pr-3' },
                      { variant: 'text', align: 'right', widths: ['w-16', 'w-20'], cellClassName: 'py-2 text-right' },
                    ]}
                  />
                ) : (
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sortedParticipants.map((p, index) => {
                      const seenSet = seenInPresenceByRoomRef.current.get(
                        activeRoom.id
                      );
                      const isOnline = resolveBattleParticipantOnline(p, {
                        onlineStudentIds,
                        seenInPresenceIds: seenSet,
                      });
                      return (
                        <tr key={p.studentId} className="h-11">
                          <td className="py-2 pr-3 font-mono text-xs font-semibold tabular-nums">
                            #{index + 1}
                          </td>
                          <td className="py-2 pr-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-slate-900 dark:text-slate-100">
                                {p.studentName}
                              </span>
                              <span
                                data-testid={`battle-participant-status-${p.studentId}`}
                                className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                  isOnline
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isOnline ? 'bg-emerald-500' : 'bg-amber-500'
                                  }`}
                                />
                                {isOnline ? 'Trực tuyến' : 'Mất kết nối'}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {p.studentCode}
                            </div>
                          </td>
                          <td className="py-2 pr-3 font-mono text-xs tabular-nums">
                            <div>
                              {p.answeredCount}/{activeRoom.questionIds.length} (đúng {p.correctCount})
                            </div>
                            {activeRoom.status === 'playing' && p.finished && (() => {
                              const eligibility = resolveBattleEarlyAwardEligibility(
                                p,
                                activeRoom.participants,
                                activeRoom.questionIds.length,
                                activeRoom.configSnapshot.topRewardCount
                              );
                              const alreadyAwarded = earlyAwardedStudentIds.has(p.studentId);
                              const awardedOrGuaranteed = alreadyAwarded || eligibility.eligible;
                              return (
                                <div
                                  data-testid={`battle-participant-finish-state-${p.studentId}`}
                                  className={`font-sans text-[11px] font-medium mt-0.5 ${
                                    awardedOrGuaranteed
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {awardedOrGuaranteed
                                    ? `Đã xong · Đạt tối đa (+${activeRoom.configSnapshot.breakRewardMinutes}p)`
                                    : 'Đã xong · Chờ xét thưởng'}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-2 pr-3 font-mono font-semibold tabular-nums">
                            {p.score}
                          </td>
                          <td className="py-2 pr-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                            {formatDuration(p.durationSeconds)}
                          </td>
                          <td className="py-2 text-right text-xs">
                            <div className="inline-flex items-center justify-end gap-2">
                              <span className="inline-flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300">
                                <Shield className="w-3.5 h-3.5 text-blue-600" />
                                {p.shieldCharges}
                              </span>
                              {p.activeDebuffs.length > 0 && (
                                <span className="text-red-600 dark:text-red-400 font-medium">
                                  [{p.activeDebuffs.map((d) => d.type).join(', ')}]
                                </span>
                              )}
                              {activeRoom.status === 'lobby' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  data-testid="battle-kick-participant-btn"
                                  aria-label={`Loại ${p.studentName} khỏi phòng chờ`}
                                  onClick={() =>
                                    void handleRemoveParticipant(
                                      p.studentId,
                                      p.studentName
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:hover:border-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-300 disabled:opacity-50 transition-colors cursor-pointer"
                                >
                                  <UserMinus className="w-3 h-3" />
                                  <span>Loại</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {sortedParticipants.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-8 text-center text-xs text-slate-500"
                        >
                          Chưa có học sinh tham gia phòng này.
                        </td>
                      </tr>
                    )}
                  </tbody>
                )}
              </table>
            </div>
          </section>

          {/* Realtime Event Feed */}
          <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-200 dark:border-slate-800">
              Nhật ký Sự kiện Realtime
            </h3>
            {loading ? (
              <div className="mt-3">
                <ListSkeleton
                  variant="compact"
                  rows={5}
                  ariaLabel="Đang tải nhật ký sự kiện..."
                />
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {activeRoom.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="text-xs pb-2.5 border-b border-slate-100 dark:border-slate-800/80 last:border-0"
                  >
                    <div className="font-mono text-[11px] text-slate-400">
                      {new Date(ev.createdAt).toLocaleTimeString('vi-VN')}
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 mt-0.5 leading-relaxed">
                      {ev.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Lớp này chưa có phòng thi đấu nào được mở.
          </p>
          <button
            type="button"
            onClick={handleCreateRoom}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Mở Phòng chờ ngay</span>
          </button>
        </div>
      )}

      {/* Persistent Battle Results History */}
      <section
        data-testid="battle-history-section"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center shrink-0 mt-0.5">
              <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Lịch sử Kết quả Thi đấu ({battleHistory.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Phòng không sử dụng tự động xóa sau <strong>1 ngày</strong>; kết quả từng trận luôn được lưu lâu dài tại đây và trong <strong>Chi tiết Lịch sử Nộp bài</strong> (chế độ Thi thử).
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <ListSkeleton
            variant="detailed"
            rows={2}
            ariaLabel="Đang tải lịch sử kết quả thi đấu..."
          />
        ) : battleHistory.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Lớp này chưa có kết quả thi đấu nào được lưu. Khi kết thúc trận đấu hoặc hết thời gian trận, bảng kết quả sẽ xuất hiện tại đây.
          </div>
        ) : (
          <div className="space-y-3">
            {battleHistory.map((entry) => {
              const isExpanded = expandedHistoryTaskIds.includes(entry.taskId);
              const leader = entry.rows[0];
              return (
                <div
                  key={entry.taskId}
                  data-testid="battle-history-card"
                  className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleHistoryExpand(entry.taskId)}
                    className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">
                          {entry.title}
                        </span>
                        <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                          Thi thử
                        </span>
                        {entry.countsTowardGradebook && entry.standardBank && (
                          <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                            Tính Điểm &amp; Xếp loại ({entry.standardBank.level}-
                            {entry.standardBank.contentCode})
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {formatSubmissionDateTime(entry.completedAt)}
                        </span>
                        <span>· {entry.participantCount} học sinh</span>
                        {entry.questionSetName && (
                          <span className="truncate max-w-sm">
                            · {entry.questionSetName}
                          </span>
                        )}
                        {!isExpanded && leader && (
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            · #1 {leader.studentName} ({leader.score} điểm)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-slate-400 shrink-0">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="overflow-x-auto px-4 pb-3 pt-2 bg-white dark:bg-slate-900">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <th className="py-2 pr-3">Hạng</th>
                            <th className="py-2 pr-4">Học sinh</th>
                            <th className="py-2 pr-4 text-right">Đúng/Tổng</th>
                            <th className="py-2 pr-4 text-right">Điểm</th>
                            <th className="py-2 pr-4 text-right">Thời gian</th>
                            <th className="py-2 pr-4 text-right">Giải lao thưởng</th>
                            <th className="py-2 text-right">Kết quả</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {entry.rows.map((r) => (
                            <tr key={r.submissionId} className="h-9">
                              <td className="py-1.5 pr-3 font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                                {r.rank <= 3 ? (
                                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                                    <Trophy className="w-3 h-3" />#{r.rank}
                                  </span>
                                ) : (
                                  `#${r.rank}`
                                )}
                              </td>
                              <td className="py-1.5 pr-4">
                                <span className="font-medium text-slate-900 dark:text-white">
                                  {r.studentName}
                                </span>
                                {r.studentCode &&
                                  r.studentCode.toLowerCase() !==
                                    r.studentName.trim().toLowerCase() && (
                                    <span className="text-[11px] text-slate-400 ml-1.5 font-mono">
                                      {r.studentCode}
                                    </span>
                                  )}
                              </td>
                              <td className="py-1.5 pr-4 font-mono tabular-nums text-right text-slate-600 dark:text-slate-300">
                                {r.correctCount}/{r.totalCount}
                              </td>
                              <td className="py-1.5 pr-4 font-mono font-semibold tabular-nums text-right text-slate-900 dark:text-white">
                                {r.score}
                              </td>
                              <td className="py-1.5 pr-4 font-mono tabular-nums text-right text-slate-500">
                                {formatDuration(r.durationSeconds)}
                              </td>
                              <td className="py-1.5 pr-4 font-mono tabular-nums text-right">
                                {r.rewardedBreakMinutes > 0 ? (
                                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                    +{r.rewardedBreakMinutes}p
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-1.5 text-right font-medium">
                                {r.metMinScore ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">
                                    Đạt (≥{r.minScore})
                                  </span>
                                ) : (
                                  <span className="text-red-600 dark:text-red-400">
                                    Chưa đạt ({r.minScore})
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal: Chỉnh sửa Cấu hình Luật & Bộ đề Thi đấu */}
      {showConfigModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="battle-config-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => !busy && setShowConfigModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <h3
                id="battle-config-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                Chỉnh sửa Cấu hình Luật & Bộ đề Thi đấu
              </h3>
              <button
                type="button"
                aria-label="Đóng hộp thoại cấu hình thi đấu"
                disabled={busy}
                onClick={() => setShowConfigModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConfigModal} className="overflow-y-auto p-6 space-y-4">
              <div>
                <label htmlFor="bt-title" className="block text-xs font-medium mb-1">
                  Tên giải đấu lớp
                </label>
                <input
                  id="bt-title"
                  type="text"
                  required
                  value={configDraft.title}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, title: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label htmlFor="bt-teacher" className="block text-xs font-medium mb-1">
                  Giáo viên tổ chức
                </label>
                <input
                  id="bt-teacher"
                  type="text"
                  required
                  value={configDraft.teacherName}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, teacherName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              {/* Nguồn Bộ đề thi đấu: Bộ đề chuẩn / Bộ đề GV tự tạo */}
              {(() => {
                const selectedMod = activeModules.find(
                  (m) => m.level.toUpperCase() === bankLevel.toUpperCase()
                );
                const modalCategories = selectedMod
                  ? getActiveCategoriesForModuleInTasks(
                      selectedMod.code,
                      activeParts,
                      db.knowledgeCategories
                    )
                  : [];
                const modalParts = selectedMod
                  ? activeParts.filter(
                      (p) =>
                        p.module === selectedMod.code &&
                        p.category === bankCategory.toUpperCase()
                    )
                  : [];
                const resolvedStandard = resolveStandardBankQuestions(
                  bankLevel,
                  bankCategory,
                  bankContentCode
                );
                const selectedCustomSet =
                  db.questionSets.find((s) => s.id === configDraft.questionSetId) ??
                  db.questionSets[0];

                return (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Bộ đề thi đấu
                      </span>
                      <div
                        role="tablist"
                        aria-label="Chọn nguồn bộ đề thi đấu"
                        className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={battleSourceMode === 'default_bank'}
                          data-testid="battle-source-default-tab"
                          onClick={() => {
                            setBattleSourceMode('default_bank');
                            if (!bankLevel && activeModules.length > 0) {
                              const sel = resolveBankSelectionFromConfig(configDraft);
                              setBankLevel(sel.level);
                              setBankCategory(sel.category);
                              setBankContentCode(sel.contentCode);
                            }
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                            battleSourceMode === 'default_bank'
                              ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          1. Bộ đề chuẩn
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={battleSourceMode === 'question_set'}
                          data-testid="battle-source-custom-tab"
                          onClick={() => {
                            setBattleSourceMode('question_set');
                            if (
                              !configDraft.questionSetId &&
                              db.questionSets.length > 0
                            ) {
                              const firstSet = db.questionSets[0];
                              setConfigDraft({
                                ...configDraft,
                                questionSetId: firstSet.id,
                                questionSetName: firstSet.title,
                                questionIds: firstSet.questionIds,
                              });
                            }
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                            battleSourceMode === 'question_set'
                              ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          2. Bộ đề GV tự tạo
                        </button>
                      </div>
                    </div>

                    {battleSourceMode === 'default_bank' ? (
                      activeModules.length > 0 ? (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label
                                htmlFor="bt-bank-level"
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                              >
                                Cấp độ (Level)
                              </label>
                              <select
                                id="bt-bank-level"
                                data-testid="battle-bank-level-select"
                                value={bankLevel}
                                onChange={(e) => {
                                  const nextLevel = e.target.value;
                                  setBankLevel(nextLevel);
                                  const nextMod = activeModules.find(
                                    (m) =>
                                      m.level.toUpperCase() ===
                                      nextLevel.toUpperCase()
                                  );
                                  const nextCats = nextMod
                                    ? getActiveCategoriesForModuleInTasks(
                                        nextMod.code,
                                        activeParts,
                                        db.knowledgeCategories
                                      )
                                    : [];
                                  const nextCat = nextCats[0]?.code ?? '';
                                  setBankCategory(nextCat);
                                  const nextParts = nextMod
                                    ? activeParts.filter(
                                        (p) =>
                                          p.module === nextMod.code &&
                                          p.category === nextCat
                                      )
                                    : [];
                                  setBankContentCode(nextParts[0]?.code ?? 'TỔNG HỢP');
                                }}
                                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {activeModules.map((m) => (
                                  <option key={m.code} value={m.level}>
                                    {m.level} — {m.title}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor="bt-bank-cat"
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                              >
                                Nhóm chuyên đề
                              </label>
                              <select
                                id="bt-bank-cat"
                                data-testid="battle-bank-category-select"
                                value={bankCategory}
                                onChange={(e) => {
                                  const nextCat = e.target.value;
                                  setBankCategory(nextCat);
                                  const nextParts = selectedMod
                                    ? activeParts.filter(
                                        (p) =>
                                          p.module === selectedMod.code &&
                                          p.category === nextCat
                                      )
                                    : [];
                                  setBankContentCode(nextParts[0]?.code ?? 'TỔNG HỢP');
                                }}
                                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {modalCategories.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {c.code} — {c.title}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor="bt-bank-part"
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                              >
                                Mã chuyên đề
                              </label>
                              <select
                                id="bt-bank-part"
                                data-testid="battle-bank-part-select"
                                value={bankContentCode}
                                onChange={(e) => setBankContentCode(e.target.value)}
                                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {modalParts.map((p) => (
                                  <option key={p.id} value={p.code}>
                                    {p.code} — {p.title}
                                  </option>
                                ))}
                                {modalParts.length > 0 && (
                                  <option value="TỔNG HỢP">
                                    TỔNG HỢP (Gộp nhóm {bankCategory})
                                  </option>
                                )}
                              </select>
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            Đang chọn:{' '}
                            <strong className="text-slate-900 dark:text-slate-100">
                              {resolvedStandard.label}
                            </strong>{' '}
                            (<span className="font-mono">{resolvedStandard.questionIds.length}</span> câu hỏi)
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                          Hiện chưa có phần kiến thức chuẩn nào đang bật (active) trong Ngân hàng Câu hỏi.
                        </p>
                      )
                    ) : db.questionSets.length > 0 ? (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="bt-set"
                          className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                        >
                          Chọn bộ đề đã lưu
                        </label>
                        <select
                          id="bt-set"
                          data-testid="battle-custom-set-select"
                          value={selectedCustomSet?.id ?? ''}
                          onChange={(e) => {
                            const set = db.questionSets.find(
                              (s) => s.id === e.target.value
                            );
                            setConfigDraft({
                              ...configDraft,
                              questionSetId: set?.id ?? null,
                              questionSetName: set?.title ?? '',
                              questionIds: set?.questionIds ?? [],
                            });
                          }}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {db.questionSets.map((qs) => (
                            <option key={qs.id} value={qs.id}>
                              {qs.title} ({qs.questionIds.length} câu)
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Chưa có bộ đề tự tạo nào. Bạn có thể chuyển sang tab 1 (Bộ đề chuẩn) hoặc tạo bộ đề trong Ngân hàng Câu hỏi.
                      </p>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="bt-time" className="block text-xs font-medium mb-1">
                    Thời gian trận (phút)
                  </label>
                  <input
                    id="bt-time"
                    data-testid="battle-time-minutes-input"
                    type="number"
                    min={1}
                    max={120}
                    step={1}
                    required
                    value={timeLimitMinutesInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setTimeLimitMinutesInput(raw);
                      const mins = Number(raw);
                      if (Number.isFinite(mins) && mins > 0) {
                        setConfigDraft({
                          ...configDraft,
                          timeLimitSeconds: battleMinutesToSeconds(mins),
                        });
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="bt-combo" className="block text-xs font-medium mb-1">
                    Ngưỡng Combo (giây)
                  </label>
                  <input
                    id="bt-combo"
                    type="number"
                    min={5}
                    value={configDraft.fastComboWindowSeconds}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        fastComboWindowSeconds: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="bt-top" className="block text-xs font-medium mb-1">
                    Top X nhận thưởng
                  </label>
                  <input
                    id="bt-top"
                    type="number"
                    min={1}
                    value={configDraft.topRewardCount}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        topRewardCount: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="bt-reward" className="block text-xs font-medium mb-1">
                    Thưởng giải lao (phút)
                  </label>
                  <input
                    id="bt-reward"
                    type="number"
                    min={0}
                    value={configDraft.breakRewardMinutes}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        breakRewardMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu Cấu hình</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel / Delete Lobby Confirmation Modal */}
      {showDeleteLobbyModal && activeRoom && activeRoom.status === 'lobby' && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          data-testid="battle-delete-lobby-modal"
          onClick={() => !busy && setShowDeleteLobbyModal(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/70 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Xác nhận hủy phòng chờ?
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Phòng <strong>{activeRoom.configSnapshot.title}</strong> ({activeRoom.participants.length} học sinh đang chờ) chưa bắt đầu nên sẽ bị xóa ngay. Sau khi hủy, bạn có thể tạo phòng mới bất cứ lúc nào.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label="Đóng hộp thoại hủy phòng chờ"
                onClick={() => setShowDeleteLobbyModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowDeleteLobbyModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Giữ lại
              </button>
              <button
                type="button"
                data-testid="battle-confirm-delete-lobby-btn"
                disabled={busy}
                onClick={handleConfirmDeleteLobby}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa phòng chờ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Room Confirmation Modal */}
      {showResetModal && activeRoom && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          data-testid="battle-reset-modal"
          onClick={() => !busy && setShowResetModal(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Xác nhận đặt lại phòng (Reset)?
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {activeRoom.status === 'playing' ? (
                      <>
                        Phòng <strong>{activeRoom.configSnapshot.title}</strong> đang thi đấu! Thao tác này sẽ <strong>xóa toàn bộ điểm và tiến độ hiện tại</strong> của {activeRoom.participants.length} học sinh để quay về Phòng chờ. Nếu muốn lưu điểm, hãy bấm <strong>Kết thúc &amp; Trao giải</strong> trước.
                      </>
                    ) : activeRoom.status === 'finished' ? (
                      <>
                        Phòng sẽ quay về Phòng chờ cho <strong>Lượt {(activeRoom.configSnapshot.matchRound ?? 1) + 1}</strong>. Kết quả của lượt vừa xong vẫn được <strong>giữ nguyên đầy đủ</strong> trong Lịch sử Kết quả Thi đấu và Chi tiết Lịch sử Nộp bài.
                      </>
                    ) : (
                      <>
                        Đặt lại toàn bộ nhật ký và chỉ số tạm của phòng chờ <strong>{activeRoom.configSnapshot.title}</strong> (giữ nguyên danh sách học sinh).
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label="Đóng hộp thoại đặt lại phòng"
                onClick={() => setShowResetModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="battle-confirm-reset-btn"
                disabled={busy}
                onClick={handleConfirmResetRoom}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Xác nhận Reset</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
