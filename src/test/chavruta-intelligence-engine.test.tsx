import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RetrievedTorahSource } from '@/features/torahAi/torahAiTypes';
import {
  createEmptyResearchSession,
  sanitizeResearchSession,
  type ChavrutaResearchSession,
} from '@/features/chavruta/chavrutaResearchTypes';
import { ChavrutaResearchBoardDrawer } from '@/features/chavruta/ChavrutaResearchBoardDrawer';
import {
  ChavrutaRoomDurableObject,
  DO_STORAGE_STATE_KEY,
  type DurableObjectStateLike,
  type DurableObjectWebSocketLike,
} from '@/server/chavrutaRoomDO';
import {
  InMemoryRoomStore,
  SupabaseRoomStore,
  hashParticipantToken,
  type PersistedParticipantRecord,
  type PersistedRoomRecord,
} from '@/server/chavrutaRoomStore';
import {
  buildChavrutaFinalReport,
  evaluateParticipantArgument,
  executeTorahIntelligenceResearch,
  planResearch,
  verifyEngineSources,
} from '@/server/torahIntelligenceEngine';
import { handleChavrutaResearchEvent } from '@/server/chavrutaResearchController';

function makePrimaryTevilatSource(): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    corpus: 'halacha',
    canonicalRef: 'Shulchan Arukh, Yoreh Deah 120:1',
    displayTitleByLang: {
      ka: 'შულხან არუხი, იორე დეა 120:1',
      he: 'שולחן ערוך, יורה דעה קכ:א',
      en: 'Shulchan Arukh, Yoreh Deah 120:1',
    },
    author: 'Rabbi Yosef Karo',
    authorByLang: {
      ka: 'რაბი იოსეფ კარო',
      he: 'רבי יוסף קארו',
      en: 'Rabbi Yosef Karo',
    },
    heRef: 'שולחן ערוך, יורה דעה קכ:א',
    heAuthor: 'רבי יוסף קארו',
    tradition: 'sephardic',
    rulingKind: 'din',
    sourceLayer: 'original',
    authorityRank: 10,
    heText: 'הלוקח כלי סעודה מן העובד כוכבים של מתכת או של זכוכית צריך להטביל.',
    kaText: 'არაებრაელისგან შეძენილი ლითონის ან მინის სუფრის ჭურჭელი საჭიროებს მიქვეში ტვილას.',
    enText: 'One who acquires metal or glass dining vessels from a non-Jew must immerse them.',
    sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh,_Yoreh_Deah.120.1',
    retrievalOrigin: 'sefaria',
    verificationLevel: 'verified_primary_text',
    directCaseMatch: true,
    attributionVerified: true,
    conclusionVerified: true,
    score: 0.98,
  };
}

function makeOfflineResponsaSource(): RetrievedTorahSource {
  return {
    sourceId: 'S2',
    corpus: 'halacha',
    canonicalRef: 'Or LeTzion 3:3:4',
    displayTitleByLang: {
      ka: 'ორ ლეციონი 3:3:4',
      he: 'אור לציון ג:ג:ד',
      en: 'Or LeTzion 3:3:4',
    },
    author: 'Rabbi Ben-Zion Abba Shaul',
    heRef: 'אור לציון ג:ג:ד',
    tradition: 'sephardic',
    rulingKind: 'din',
    sourceLayer: 'interpretation',
    authorityRank: 55,
    heText: 'SHOULD_BE_STRIPPED_WHEN_UNVERIFIED',
    kaText: 'ხსენებული პოზიცია საჭიროებს ბეჭდურ გამოცემაში გადამოწმებას.',
    enText: 'Referenced position requires verification against the printed edition.',
    sourceUrl: 'https://www.sefaria.org/Or_LeTzion.3.3.4',
    retrievalOrigin: 'offline_reference',
    verificationLevel: 'unverified_reference',
    score: 0.72,
  };
}

class FakeSocket implements DurableObjectWebSocketLike {
  sent: Array<Record<string, unknown>> = [];
  attachment: unknown;
  closed = false;
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close() {
    this.closed = true;
  }
  serializeAttachment(value: unknown) {
    this.attachment = value;
  }
  deserializeAttachment() {
    return this.attachment;
  }
}

function createFakeDoState(): DurableObjectStateLike & {
  backing: Map<string, unknown>;
  sockets: DurableObjectWebSocketLike[];
} {
  const backing = new Map<string, unknown>();
  const sockets: DurableObjectWebSocketLike[] = [];
  return {
    backing,
    sockets,
    storage: {
      async get<T = unknown>(key: string) {
        return backing.get(key) as T | undefined;
      },
      async put(key: string, value: unknown) {
        backing.set(key, JSON.parse(JSON.stringify(value)));
      },
      async delete(key: string) {
        return backing.delete(key);
      },
      async setAlarm() {},
    },
    acceptWebSocket(ws: DurableObjectWebSocketLike) {
      sockets.push(ws);
    },
    getWebSockets() {
      return sockets;
    },
    async blockConcurrencyWhile<T>(cb: () => Promise<T>) {
      return cb();
    },
  };
}

async function seedRoom(store: InMemoryRoomStore) {
  const now = 1_750_000_000_000;
  const hostToken = 'host_secret_tok_12345';
  const partToken = 'part_secret_tok_67890';
  const room: PersistedRoomRecord = {
    id: 'room_intel_1',
    inviteCode: 'TEST-1234',
    title: 'Tevilat Keilim Study',
    visibility: 'private',
    lang: 'ka',
    studyLevel: 'intermediate',
    hostId: 'host_1',
    settings: {
      allowSelfUnmute: true,
      allowParticipantAskRabbi: true,
      allowParticipantScreenShare: false,
      isLocked: false,
    },
    syncedDaf: {
      tractateId: 'avodah_zarah',
      dafId: '75b',
      folioLabel: 'Avodah Zarah 75b',
      updatedAt: now,
      updatedByName: 'Host',
    },
    chat: [],
    rabbiState: {
      status: 'disconnected',
      expression: 'listening',
      errorMessage: null,
      errorCode: null,
      floorParticipantId: 'host_1',
      floorParticipantName: 'Host',
      syncedRefLabel: null,
    },
    creatorTokenHash: hashParticipantToken(hostToken),
    createdAt: now,
    updatedAt: now,
    expiresAt: now + 3_600_000,
    closedAt: null,
  };
  const host: PersistedParticipantRecord = {
    id: 'host_1',
    roomId: room.id,
    name: 'Host Rabbi',
    role: 'host',
    muted: false,
    videoOn: false,
    screenSharing: false,
    handRaisedAt: null,
    isSpotlight: false,
    hasRabbiFloor: true,
    tokenHash: hashParticipantToken(hostToken),
    connected: true,
    joinedAt: now,
    lastSeenAt: now,
  };
  const participant: PersistedParticipantRecord = {
    id: 'part_2',
    roomId: room.id,
    name: 'Learner B',
    role: 'participant',
    muted: false,
    videoOn: false,
    screenSharing: false,
    handRaisedAt: null,
    isSpotlight: false,
    hasRabbiFloor: false,
    tokenHash: hashParticipantToken(partToken),
    connected: true,
    joinedAt: now + 1,
    lastSeenAt: now + 1,
  };
  await store.createRoom(room, host);
  await store.addParticipant(participant, room.expiresAt);
  return { room, hostToken, partToken, now };
}

describe('Chavruta Live ↔ Torah Intelligence Engine integration', () => {
  it('1 & 2. Torah AI ask route and Chavruta controller share the single torahIntelligenceEngine', () => {
    const askSrc = readFileSync(resolve(process.cwd(), 'src/routes/api/torah/ask.ts'), 'utf8');
    const ctrlSrc = readFileSync(
      resolve(process.cwd(), 'src/server/chavrutaResearchController.ts'),
      'utf8',
    );
    expect(askSrc).toContain('torahIntelligenceEngine');
    expect(ctrlSrc).toContain('executeTorahIntelligenceResearch');

    const question = 'არაებრაელისგან ნაყიდი ღვინის მინის ბოთლის ხელახალი გამოყენება წყლისთვის — რა არის დინი?';
    const planQa = planResearch({ question, scope: 'halacha', mode: 'qa' });
    const planDeepA = planResearch({ question, scope: 'halacha', mode: 'deep_study' });
    const planDeepB = planResearch({ question, scope: 'halacha', mode: 'deep_study' });
    expect(planQa.archetype).toBe('practical_halacha');
    expect(planDeepA.archetype).toBe('deep_sugya');
    expect(planDeepA).toEqual(planDeepB);
  });

  it('3 & 4. Unverified offline responsa stay UNVERIFIED_REFERENCE and fabricated refs are dropped', async () => {
    const verified = verifyEngineSources([makePrimaryTevilatSource(), makeOfflineResponsaSource()]);
    const offline = verified.find((s) => s.canonicalRef.includes('Or LeTzion'))!;
    expect(offline.evidenceStatus).toBe('UNVERIFIED_REFERENCE');
    expect(offline.verificationLevel).toBe('unverified_reference');
    expect(offline.heText).toBeUndefined();
    expect(offline.sourceUrl).toBe('');

    const result = await executeTorahIntelligenceResearch({
      question: 'რა არის დინი ღვინის ბოთლის ხელახალი გამოყენებაზე?',
      lang: 'ka',
      scope: 'halacha',
      provider: { provider: 'gemini', apiKey: 'test-only', source: 'system', model: 'test' },
      chavrutaRole: 'researcher',
      deps: {
        fallbackDeps: {
          retrieve: async () => ({
            sources: [makePrimaryTevilatSource(), makeOfflineResponsaSource()],
            pgvectorCount: 0,
            sefariaCount: 1,
          }),
        },
        generateText: async () =>
          [
            'შულხან არუხი იორე დეა 120:1 [S1] განიხილავს ლითონის და მინის სუფრის ჭურჭლის ტვილას.',
            'ორ ლეციონის მითითება [S2] გადაუმოწმებელია ბეჭდურ გამოცემაში.',
            'ასევე იხილეთ გამოგონილი წყარო Shulchan Arukh, Yoreh Deah 999:99 [S99].',
            '[[TORAH_META_JSON]]{"verificationStatus":"partial","practicalOutcome":"unresolved","citations":[{"sourceId":"S1","quoteType":"paraphrase"},{"sourceId":"S2","quoteType":"paraphrase"},{"sourceId":"S99","quoteType":"direct"}]}[[/TORAH_META_JSON]]',
          ].join('\n'),
      },
    });

    expect(result.boardSources.some((s) => s.canonicalRef.includes('999:99'))).toBe(false);
    const boardOffline = result.boardSources.find((s) => s.canonicalRef.includes('Or LeTzion'));
    expect(boardOffline?.evidenceStatus).toBe('UNVERIFIED_REFERENCE');
    expect(boardOffline?.heText).toBeUndefined();
    expect(boardOffline?.sourceUrl).toBe('');
  });

  it('5. Independent 7-criteria evaluation produces identical results regardless of speaker identity', () => {
    const sources = [
      {
        sourceId: 'S1',
        index: 1,
        canonicalRef: 'Shulchan Arukh, Yoreh Deah 120:1',
        displayTitle: 'შულხან არუხი, იორე დეა 120:1',
        corpus: 'halacha',
        tradition: 'sephardic' as const,
        rulingKind: 'din',
        quoteType: 'paraphrase' as const,
        sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh,_Yoreh_Deah.120.1',
        verified: true,
        retrievalOrigin: 'sefaria' as const,
        verificationLevel: 'verified_primary_text' as const,
        evidenceStatus: 'VERIFIED_PRIMARY' as const,
        directCaseMatch: true,
        attributionVerified: true,
        conclusionVerified: true,
      },
    ];

    const evalA = evaluateParticipantArgument({
      argument: {
        id: 'a1',
        participantId: 'host_1',
        participantName: 'Host Rabbi',
        text: 'ორ ლეციონი ამბობს რომ უეჭველად თავისუფალია ყველა სეფარდი.',
        citedRefs: ['Or LeTzion 3:3:4'],
        createdAt: 1,
      },
      sources,
      activeQuestion: 'ღვინის ბოთლი წყლისთვის',
      lang: 'ka',
      role: 'moderator',
    });

    const evalB = evaluateParticipantArgument({
      argument: {
        id: 'a2',
        participantId: 'part_99',
        participantName: 'New Guest',
        text: 'ორ ლეციონი ამბობს რომ უეჭველად თავისუფალია ყველა სეფარდი.',
        citedRefs: ['Or LeTzion 3:3:4'],
        createdAt: 2,
      },
      sources,
      activeQuestion: 'ღვინის ბოთლი წყლისთვის',
      lang: 'ka',
      role: 'moderator',
    });

    expect(evalA.status).toBe(evalB.status);
    expect(evalA.criteria).toEqual(evalB.criteria);
    expect(Object.keys(evalA.criteria)).toHaveLength(7);
    expect('score' in evalA).toBe(false);

    const supported = evaluateParticipantArgument({
      argument: {
        id: 'a3',
        participantId: 'part_2',
        participantName: 'Learner B',
        text: 'შულხან არუხი იორე დეა 120:1 განმარტავს მინის ჭურჭლის საკითხს.',
        citedRefs: ['Shulchan Arukh, Yoreh Deah 120:1'],
        createdAt: 3,
      },
      sources,
      activeQuestion: 'ღვინის ბოთლი წყლისთვის',
      lang: 'ka',
      role: 'researcher',
    });
    expect(supported.status).toBe('supported');
    expect(supported.criteria.sourceExists).toBe(true);
    expect(supported.criteria.relevantToCase).toBe(true);
  });

  it('6, 7, 8, 9, 10, 11. DO sync, dedup, auth, multi-turn history, atomic commit, reload, and 10-point report', async () => {
    const store = new InMemoryRoomStore();
    const { room, now } = await seedRoom(store);
    const seenHistories: number[] = [];

    const deps = {
      fallbackDeps: {
        retrieve: async () => ({
          sources: [makePrimaryTevilatSource(), makeOfflineResponsaSource()],
          pgvectorCount: 0,
          sefariaCount: 1,
        }),
      },
      generateText: async ({ history }: { history: unknown[] }) => {
        seenHistories.push(history.length);
        return [
          'შულხან არუხი იორე დეა 120:1 [S1] აფასებს მინის და ლითონის სუფრის ჭურჭელს.',
          'ორ ლეციონის [S2] მითითება ჯერ გადაუმოწმებელია.',
          '[[TORAH_META_JSON]]{"verificationStatus":"partial","practicalOutcome":"unresolved","citations":[{"sourceId":"S1","quoteType":"paraphrase"},{"sourceId":"S2","quoteType":"paraphrase"}]}[[/TORAH_META_JSON]]',
        ].join('\n');
      },
    };

    const doState = createFakeDoState();
    const roomDo = new ChavrutaRoomDurableObject(doState, {}, { store, now: () => now, researchEngineDeps: deps });

    const wsHost = new FakeSocket();
    const wsPart = new FakeSocket();
    wsHost.serializeAttachment({ participantId: 'host_1', roomId: room.id, connectedAt: now });
    wsPart.serializeAttachment({ participantId: 'part_2', roomId: room.id, connectedAt: now });
    doState.sockets.push(wsHost, wsPart);

    // Hydrate DO state first
    await (roomDo as unknown as { ensureLoaded: (id: string) => Promise<void> }).ensureLoaded(room.id);

    // Non-host tries to switch AI role -> forbidden
    await roomDo.webSocketMessage(wsPart, JSON.stringify({ type: 'research:set_role', role: 'teacher' }));
    expect(wsPart.sent.some((m) => m['type'] === 'error' && m['code'] === 'forbidden')).toBe(true);

    // Host switches role -> synced to BOTH sockets
    await roomDo.webSocketMessage(wsHost, JSON.stringify({ type: 'research:set_role', role: 'moderator' }));
    const hostRoleEv = wsHost.sent.findLast((m) => m['type'] === 'research:state');
    const partRoleEv = wsPart.sent.findLast((m) => m['type'] === 'research:state');
    expect((hostRoleEv?.['session'] as ChavrutaResearchSession).aiRole).toBe('moderator');
    expect((partRoleEv?.['session'] as ChavrutaResearchSession).aiRole).toBe('moderator');

    // Submit question & verify duplicate id is ignored
    await roomDo.webSocketMessage(
      wsHost,
      JSON.stringify({
        type: 'research:submit_question',
        id: 'q1',
        text: 'ღვინის ბოთლი წყლისთვის — რა არის დინი?',
      }),
    );
    await roomDo.webSocketMessage(
      wsHost,
      JSON.stringify({
        type: 'research:submit_question',
        id: 'q1',
        text: 'ღვინის ბოთლი წყლისთვის — რა არის დინი?',
      }),
    );
    expect(seenHistories).toEqual([0]);

    // Participant adds argument with spoofed participantId/participantName -> server overrides with verified actor
    await roomDo.webSocketMessage(
      wsPart,
      JSON.stringify({
        type: 'research:add_argument',
        id: 'arg_b1',
        participantId: 'host_1',
        participantName: 'SPOOFED HOST',
        text: 'შულხან არუხი 120:1 ეხება სუფრის ჭურჭელს.',
        citedRefs: ['Shulchan Arukh, Yoreh Deah 120:1'],
      }),
    );
    const afterArg = wsHost.sent.findLast((m) => m['type'] === 'research:state')?.[
      'session'
    ] as ChavrutaResearchSession;
    expect(afterArg.participantArguments).toHaveLength(1);
    expect(afterArg.participantArguments[0]?.participantId).toBe('part_2');
    expect(afterArg.participantArguments[0]?.participantName).toBe('Learner B');

    // Identical source verification statuses seen by both participants
    const partSnap = wsPart.sent.findLast((m) => m['type'] === 'research:state')?.[
      'session'
    ] as ChavrutaResearchSession;
    expect(partSnap.sources.map((s) => s.evidenceStatus)).toEqual(
      afterArg.sources.map((s) => s.evidenceStatus),
    );

    // Follow-up question receives multi-turn history
    await roomDo.webSocketMessage(
      wsPart,
      JSON.stringify({
        type: 'research:submit_question',
        id: 'q2',
        text: 'და თუ სუფრაზე არ გამაქვს?',
      }),
    );
    expect(seenHistories).toEqual([0, 2]);

    // Evaluate argument & generate 10-point report (host only)
    await roomDo.webSocketMessage(
      wsPart,
      JSON.stringify({ type: 'research:evaluate_argument', argumentId: 'arg_b1' }),
    );
    await roomDo.webSocketMessage(wsPart, JSON.stringify({ type: 'research:generate_report' }));
    expect(wsPart.sent.at(-1)?.['code']).toBe('forbidden');

    await roomDo.webSocketMessage(wsHost, JSON.stringify({ type: 'research:generate_report' }));
    const withReport = wsHost.sent.findLast((m) => m['type'] === 'research:state')?.[
      'session'
    ] as ChavrutaResearchSession;
    expect(withReport.report).toBeTruthy();
    expect(withReport.report!.participantPositions).toHaveLength(1);
    expect(withReport.report!.practicalOutcomeDistinctions?.unresolved).toBe(true);
    expect(withReport.report!.practicalOutcomeDistinctions?.establishedObligation).toBe(false);

    // Reload recovery from DO storage & InMemoryRoomStore
    const persisted = await store.getRoomById(room.id);
    expect(persisted?.room.researchSession?.aiComments).toHaveLength(2);
    expect(doState.backing.has(DO_STORAGE_STATE_KEY)).toBe(true);
    const rehydrated = sanitizeResearchSession(persisted?.room.researchSession);
    expect(rehydrated?.report?.id).toBe(withReport.report?.id);

    // Restrict allowParticipantAskRabbi -> participant blocked
    const errors: Array<{ code: string; message: string }> = [];
    const blocked = await handleChavrutaResearchEvent({
      event: { type: 'research:submit_question', id: 'q3', text: 'ტესტი' },
      session: rehydrated,
      actor: { id: 'part_2', name: 'Learner B', role: 'participant' },
      settings: {
        allowSelfUnmute: true,
        allowParticipantAskRabbi: false,
        allowParticipantScreenShare: false,
        isLocked: false,
      },
      lang: 'ka',
      studyLevel: 'intermediate',
      engineDeps: deps,
      onState: () => {},
      onStatus: () => {},
      onPersist: async () => {},
      onError: (code, message) => errors.push({ code, message }),
    });
    expect(errors[0]?.code).toBe('rabbi_ask_restricted');
    expect(blocked.aiComments).toHaveLength(2);

    // Atomic commit: failing AI call must NOT save partial text or touch history
    const failed = await handleChavrutaResearchEvent({
      event: { type: 'research:submit_question', id: 'q_fail', text: 'ეს ჩაიშლება' },
      session: rehydrated,
      actor: { id: 'host_1', name: 'Host Rabbi', role: 'host' },
      settings: room.settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      engineDeps: {
        fallbackDeps: deps.fallbackDeps,
        generateText: async () => {
          throw new Error('upstream_secret_key_boom');
        },
      },
      onState: () => {},
      onStatus: () => {},
      onPersist: async () => {},
      onError: (code, message) => {
        expect(message).not.toContain('upstream_secret_key_boom');
        errors.push({ code, message });
      },
    });
    expect(failed.status).toBe('error');
    expect(failed.aiComments).toHaveLength(2);
    expect(failed.history).toHaveLength(4);
  });

  it('7b. SupabaseRoomStore preserves both _creatorTokenHash and _researchSession on partial updates', async () => {
    const dbRow: Record<string, unknown> = {
      id: 'room_sb_1',
      rabbi_state: {
        status: 'disconnected',
        expression: 'listening',
        _creatorTokenHash: 'hash_keep_me',
      },
    };
    const fetchSpy = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        return new Response(JSON.stringify([{ rabbi_state: dbRow['rabbi_state'] }]), { status: 200 });
      }
      if (init?.method === 'PATCH' && typeof init.body === 'string') {
        const body = JSON.parse(init.body) as Record<string, unknown>;
        if ('rabbi_state' in body) dbRow['rabbi_state'] = body['rabbi_state'];
      }
      return new Response(null, { status: 204 });
    });

    const sb = new SupabaseRoomStore({
      supabaseUrl: 'https://example.supabase.co',
      serviceRoleKey: 'service_key_test_12345',
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    const rs = createEmptyResearchSession('crs_sb_1', 123);
    rs.activeQuestion = 'ტესტის კითხვა';
    await sb.updateRoom('room_sb_1', { researchSession: rs });

    const stored = dbRow['rabbi_state'] as Record<string, unknown>;
    expect(stored['_creatorTokenHash']).toBe('hash_keep_me');
    expect((stored['_researchSession'] as ChavrutaResearchSession).sessionId).toBe('crs_sb_1');

    // Now update rabbiState only — _researchSession and _creatorTokenHash MUST survive
    await sb.updateRoom('room_sb_1', {
      rabbiState: {
        status: 'connected',
        expression: 'speaking',
        errorMessage: null,
        errorCode: null,
        floorParticipantId: null,
        floorParticipantName: null,
        syncedRefLabel: null,
      },
    });
    const after = dbRow['rabbi_state'] as Record<string, unknown>;
    expect(after['_creatorTokenHash']).toBe('hash_keep_me');
    expect((after['_researchSession'] as ChavrutaResearchSession).activeQuestion).toBe('ტესტის კითხვა');
    expect(after['status']).toBe('connected');
  });

  it('12. ChavrutaResearchBoardDrawer renders cleanly in ka, he (RTL), and en', () => {
    const session = createEmptyResearchSession('crs_ui_1', 100);
    session.activeQuestion = 'რა არის დინი?';
    session.archetype = 'practical_halacha';
    session.depth = 'full_research';
    session.practicalOutcome = 'unresolved';
    session.sources = [
      {
        sourceId: 'S1',
        index: 1,
        canonicalRef: 'Shulchan Arukh, Yoreh Deah 120:1',
        displayTitle: 'შულხან არუხი, იორე დეა 120:1',
        heRef: 'שולחן ערוך, יורה דעה קכ:א',
        corpus: 'halacha',
        tradition: 'sephardic',
        rulingKind: 'din',
        quoteType: 'paraphrase',
        sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh,_Yoreh_Deah.120.1',
        verified: true,
        retrievalOrigin: 'sefaria',
        verificationLevel: 'verified_primary_text',
        evidenceStatus: 'VERIFIED_PRIMARY',
        directCaseMatch: true,
      },
    ];
    session.report = buildChavrutaFinalReport({
      session,
      lang: 'ka',
      generatedByName: 'Host',
      now: 200,
    });

    const onSetRole = vi.fn();
    const { rerender } = render(
      <ChavrutaResearchBoardDrawer
        open
        onClose={() => {}}
        lang="ka"
        session={session}
        status="ready"
        isModerator
        canAskRabbi
        onSetRole={onSetRole}
        onSubmitQuestion={() => {}}
        onAddArgument={() => {}}
        onEvaluateArgument={() => {}}
        onGenerateReport={() => {}}
        onReset={() => {}}
      />,
    );

    expect(screen.getByTestId('chavruta-research-board-drawer')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('საერთო კვლევის დაფა')).toBeInTheDocument();
    expect(screen.getByText('დადასტურებული პირველწყარო')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('research-role-teacher'));
    expect(onSetRole).toHaveBeenCalledWith('teacher');

    rerender(
      <ChavrutaResearchBoardDrawer
        open
        onClose={() => {}}
        lang="he"
        session={session}
        status="ready"
        isModerator={false}
        canAskRabbi={false}
        onSetRole={() => {}}
        onSubmitQuestion={() => {}}
        onAddArgument={() => {}}
        onEvaluateArgument={() => {}}
        onGenerateReport={() => {}}
        onReset={() => {}}
      />,
    );
    expect(screen.getByTestId('chavruta-research-board-drawer')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('לוח מחקר משותף')).toBeInTheDocument();

    rerender(
      <ChavrutaResearchBoardDrawer
        open
        onClose={() => {}}
        lang="en"
        session={session}
        status="ready"
        isModerator
        canAskRabbi
        onSetRole={() => {}}
        onSubmitQuestion={() => {}}
        onAddArgument={() => {}}
        onEvaluateArgument={() => {}}
        onGenerateReport={() => {}}
        onReset={() => {}}
      />,
    );
    expect(screen.getByText('Shared Research Board')).toBeInTheDocument();
  });
});
