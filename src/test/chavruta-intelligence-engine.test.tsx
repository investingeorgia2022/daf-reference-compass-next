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
import { createChavrutaRoomHub, type RoomSocketAdapter } from '@/server/chavrutaRoomHub';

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

  it('7a. Durable Object does not mutate or broadcast research when the canonical store rejects persistence', async () => {
    class RejectResearchUpdateStore extends InMemoryRoomStore {
      override async updateRoom(
        roomId: string,
        patch: import('../server/chavrutaRoomStore').RoomPatch,
      ): Promise<void> {
        if (patch.researchSession) {
          throw new Error('simulated canonical research write failure');
        }
        return super.updateRoom(roomId, patch);
      }
    }

    const store = new RejectResearchUpdateStore();
    const { room, now } = await seedRoom(store);
    const doState = createFakeDoState();
    const roomDo = new ChavrutaRoomDurableObject(doState, {}, { store, now: () => now });
    const wsHost = new FakeSocket();
    wsHost.serializeAttachment({ participantId: 'host_1', roomId: room.id, connectedAt: now });
    doState.sockets.push(wsHost);
    await (roomDo as unknown as { ensureLoaded: (id: string) => Promise<void> }).ensureLoaded(room.id);

    await expect(
      roomDo.webSocketMessage(
        wsHost,
        JSON.stringify({
          type: 'research:add_argument',
          id: 'arg_store_failure',
          text: 'A source must be checked before reaching a ruling.',
        }),
      ),
    ).rejects.toThrow('simulated canonical research write failure');

    expect(
      wsHost.sent.some(
        (event) => event['type'] === 'error' && event['code'] === 'room_store_unavailable',
      ),
    ).toBe(true);
    expect(wsHost.sent.some((event) => event['type'] === 'research:state')).toBe(false);
    const persisted = await store.getRoomById(room.id);
    expect(persisted?.room.researchSession).toBeUndefined();
    const localSnapshot = doState.backing.get(DO_STORAGE_STATE_KEY) as
      | { researchSession?: ChavrutaResearchSession }
      | undefined;
    expect(localSnapshot?.researchSession).toBeUndefined();
  });

  it('7a2. Durable Object broadcasts after canonical persistence even if its local snapshot write fails', async () => {
    const store = new InMemoryRoomStore();
    const { room, now } = await seedRoom(store);
    const doState = createFakeDoState();
    const roomDo = new ChavrutaRoomDurableObject(doState, {}, { store, now: () => now });
    const wsHost = new FakeSocket();
    wsHost.serializeAttachment({ participantId: 'host_1', roomId: room.id, connectedAt: now });
    doState.sockets.push(wsHost);
    await (roomDo as unknown as { ensureLoaded: (id: string) => Promise<void> }).ensureLoaded(room.id);

    doState.storage.put = async () => {
      throw new Error('simulated local snapshot write failure');
    };

    await roomDo.webSocketMessage(
      wsHost,
      JSON.stringify({
        type: 'research:add_argument',
        id: 'arg_snapshot_failure',
        text: 'A source must be checked before reaching a ruling.',
      }),
    );

    const stateEvent = wsHost.sent.findLast((event) => event['type'] === 'research:state');
    expect(stateEvent).toBeTruthy();
    const session = stateEvent?.['session'] as ChavrutaResearchSession;
    expect(session.participantArguments.map((argument) => argument.id)).toContain(
      'arg_snapshot_failure',
    );
    const persisted = await store.getRoomById(room.id);
    expect(persisted?.room.researchSession?.participantArguments.map((argument) => argument.id)).toContain(
      'arg_snapshot_failure',
    );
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
    // Drawer must render above room modal overlays (z-[430]/z-[455]/z-[460]) matching ContextDrawer/VisualStudio.
    expect(screen.getByTestId('chavruta-research-board-drawer').className).toContain('z-[999]');
  });

  const makeMockDeps = (overrides: { generateText: () => Promise<string> }) => ({
    fallbackDeps: {
      translateVariants: async () => ['טבילת כלים יורה דעה'],
      retrieve: async () => ({
        sources: [makePrimaryTevilatSource(), makeOfflineResponsaSource()],
        pgvectorCount: 0,
        sefariaCount: 1,
        usedFallback: true,
      }),
    },
    generateText: overrides.generateText,
  });

  it('13. Concurrency: parallel arguments preserve both entries with strictly monotonic versions', async () => {
    let current: ChavrutaResearchSession | undefined = createEmptyResearchSession('crs_conc_1', 1000);
    let queue: Promise<void> = Promise.resolve();
    const runSerialized = <T,>(fn: () => Promise<T>): Promise<T> => {
      const next = queue.then(fn, fn);
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    };
    const versions: number[] = [];
    const settings = {
      allowSelfUnmute: true,
      allowParticipantAskRabbi: true,
      allowParticipantScreenShare: false,
      isLocked: false,
    };

    const p1 = handleChavrutaResearchEvent({
      event: { type: 'research:add_argument', id: 'arg_host', text: 'მასპინძლის არგუმენტი' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      actor: { id: 'host_1', name: 'Host', role: 'host' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      onState: (next) => {
        versions.push(next.version);
      },
      onStatus: () => {},
      onPersist: async (next) => {
        await new Promise((r) => setTimeout(r, 15));
        current = next;
      },
      onError: () => {},
    });

    const p2 = handleChavrutaResearchEvent({
      event: { type: 'research:add_argument', id: 'arg_part', text: 'მონაწილის არგუმენტი' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      actor: { id: 'part_2', name: 'Learner B', role: 'participant' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      onState: (next) => {
        versions.push(next.version);
      },
      onStatus: () => {},
      onPersist: async (next) => {
        await new Promise((r) => setTimeout(r, 5));
        current = next;
      },
      onError: () => {},
    });

    await Promise.all([p1, p2]);
    expect(current?.participantArguments).toHaveLength(2);
    expect(current?.participantArguments.map((a) => a.id).sort()).toEqual(['arg_host', 'arg_part']);
    expect(versions).toHaveLength(2);
    expect(versions[1]!).toBeGreaterThan(versions[0]!);
  });

  it('14. Concurrency: in-flight AI completion preserves concurrent argument and role updates', async () => {
    let current: ChavrutaResearchSession | undefined = createEmptyResearchSession('crs_conc_2', 1000);
    let queue: Promise<void> = Promise.resolve();
    const inFlightQuestionIds = new Set<string>();
    const runSerialized = <T,>(fn: () => Promise<T>): Promise<T> => {
      const next = queue.then(fn, fn);
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    };
    const settings = {
      allowSelfUnmute: true,
      allowParticipantAskRabbi: true,
      allowParticipantScreenShare: false,
      isLocked: false,
    };

    let resolveLlm!: (val: string) => void;
    const llmStarted = new Promise<void>((resolve) => {
      // resolved inside generateText
      setTimeout(resolve, 0);
    });
    const deps = makeMockDeps({
      generateText: async () =>
        new Promise<string>((resolve) => {
          resolveLlm = resolve;
        }),
    });

    const aiPromise = handleChavrutaResearchEvent({
      event: { type: 'research:submit_question', id: 'q_slow', text: 'ტვილას წესი' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      inFlightQuestionIds,
      actor: { id: 'host_1', name: 'Host', role: 'host' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      engineDeps: deps,
      onState: () => {},
      onStatus: () => {},
      onPersist: async (next) => {
        current = next;
      },
      onError: () => {},
    });

    await llmStarted;
    await new Promise((r) => setTimeout(r, 15));

    // Concurrent updates while AI call is in flight
    await handleChavrutaResearchEvent({
      event: { type: 'research:set_role', role: 'moderator' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      actor: { id: 'host_1', name: 'Host', role: 'host' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      onState: () => {},
      onStatus: () => {},
      onPersist: async (next) => {
        current = next;
      },
      onError: () => {},
    });
    await handleChavrutaResearchEvent({
      event: { type: 'research:add_argument', id: 'arg_mid', text: 'მსვლელობისას დამატებული არგუმენტი' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      actor: { id: 'part_2', name: 'Learner B', role: 'participant' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      onState: () => {},
      onStatus: () => {},
      onPersist: async (next) => {
        current = next;
      },
      onError: () => {},
    });

    resolveLlm('შულხან არუხი, იორე დეა 120:1 [S1] — დადასტურებული პასუხი.');
    await aiPromise;

    expect(current?.aiRole).toBe('moderator');
    expect(current?.participantArguments.map((a) => a.id)).toEqual(['arg_mid']);
    expect(current?.aiComments.map((c) => c.id)).toEqual(['q_slow']);
    expect(inFlightQuestionIds.size).toBe(0);
  });

  it('15. Concurrency: reset while AI is in flight discards stale answer and keeps clean session', async () => {
    let current: ChavrutaResearchSession | undefined = createEmptyResearchSession('crs_before_reset', 1000);
    let queue: Promise<void> = Promise.resolve();
    const inFlightQuestionIds = new Set<string>();
    const runSerialized = <T,>(fn: () => Promise<T>): Promise<T> => {
      const next = queue.then(fn, fn);
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    };
    const settings = {
      allowSelfUnmute: true,
      allowParticipantAskRabbi: true,
      allowParticipantScreenShare: false,
      isLocked: false,
    };

    let resolveLlm!: (val: string) => void;
    const deps = makeMockDeps({
      generateText: async () =>
        new Promise<string>((resolve) => {
          resolveLlm = resolve;
        }),
    });

    const staleAi = handleChavrutaResearchEvent({
      event: { type: 'research:submit_question', id: 'q_stale', text: 'ძველი კითხვა' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      inFlightQuestionIds,
      actor: { id: 'host_1', name: 'Host', role: 'host' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      engineDeps: deps,
      onState: () => {},
      onStatus: () => {},
      onPersist: async (next) => {
        current = next;
      },
      onError: () => {},
    });

    await new Promise((r) => setTimeout(r, 15));

    await handleChavrutaResearchEvent({
      event: { type: 'research:reset' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      actor: { id: 'host_1', name: 'Host', role: 'host' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      onState: () => {},
      onStatus: () => {},
      onPersist: async (next) => {
        current = next;
      },
      onError: () => {},
    });

    const resetSessionId = current?.sessionId;
    expect(resetSessionId).not.toBe('crs_before_reset');

    resolveLlm('ეს პასუხი არ უნდა ჩაიწეროს [S1].');
    await staleAi;

    expect(current?.sessionId).toBe(resetSessionId);
    expect(current?.aiComments).toHaveLength(0);
    expect(current?.sources).toHaveLength(0);
    expect(current?.activeQuestion).toBe('');
  });

  it('16. Concurrency: duplicate concurrent submit_question invokes LLM only once', async () => {
    let current: ChavrutaResearchSession | undefined = createEmptyResearchSession('crs_dedupe', 1000);
    let queue: Promise<void> = Promise.resolve();
    const inFlightQuestionIds = new Set<string>();
    const runSerialized = <T,>(fn: () => Promise<T>): Promise<T> => {
      const next = queue.then(fn, fn);
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    };
    const settings = {
      allowSelfUnmute: true,
      allowParticipantAskRabbi: true,
      allowParticipantScreenShare: false,
      isLocked: false,
    };

    const generateText = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 25));
      return 'პასუხი ერთხელ [S1].';
    });
    const deps = makeMockDeps({ generateText });

    const callA = handleChavrutaResearchEvent({
      event: { type: 'research:submit_question', id: 'q_dup', text: 'დუბლირებული კითხვა' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      inFlightQuestionIds,
      actor: { id: 'host_1', name: 'Host', role: 'host' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      engineDeps: deps,
      onState: () => {},
      onStatus: () => {},
      onPersist: async (next) => {
        current = next;
      },
      onError: () => {},
    });
    const callB = handleChavrutaResearchEvent({
      event: { type: 'research:submit_question', id: 'q_dup', text: 'დუბლირებული კითხვა' },
      session: current,
      getCurrentSession: () => current,
      runSerialized,
      inFlightQuestionIds,
      actor: { id: 'host_1', name: 'Host', role: 'host' },
      settings,
      lang: 'ka',
      studyLevel: 'intermediate',
      engineDeps: deps,
      onState: () => {},
      onStatus: () => {},
      onPersist: async (next) => {
        current = next;
      },
      onError: () => {},
    });

    await Promise.all([callA, callB]);
    expect(generateText).toHaveBeenCalledTimes(1);
    expect(current?.aiComments).toHaveLength(1);
  });

  it('17. ChavrutaRoomHub serializes research events, syncs all peers, and never leaks userApiKey', async () => {
    const store = new InMemoryRoomStore();
    let resolveLlm!: (val: string) => void;
    let markLlmStarted!: () => void;
    const llmStarted = new Promise<void>((resolve) => {
      markLlmStarted = resolve;
    });
    const deps = makeMockDeps({
      generateText: async () => {
        markLlmStarted();
        return new Promise<string>((resolve) => {
          resolveLlm = resolve;
        });
      },
    });
    const hub = createChavrutaRoomHub({ store, researchEngineDeps: deps });

    const created = await hub.createRoom({
      title: 'Hub Concurrency Room',
      displayName: 'Host Rabbi',
      visibility: 'private',
      lang: 'ka',
      studyLevel: 'intermediate',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joined = await hub.joinRoom({
      roomIdOrCode: created.data.room.id,
      displayName: 'Learner B',
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    const makeHubSocket = () => {
      let onMsg: ((raw: string) => void) | null = null;
      let onCloseFn: (() => void) | null = null;
      const sentRaw: string[] = [];
      const adapter: RoomSocketAdapter = {
        send: (raw) => sentRaw.push(raw),
        close: () => onCloseFn?.(),
        onMessage: (h) => {
          onMsg = h;
        },
        onClose: (h) => {
          onCloseFn = h;
        },
      };
      return {
        adapter,
        sentRaw,
        sent: () => sentRaw.map((r) => JSON.parse(r) as Record<string, unknown>),
        emit: (payload: Record<string, unknown>) => onMsg?.(JSON.stringify(payload)),
      };
    };

    const hostSock = makeHubSocket();
    const partSock = makeHubSocket();
    hub.attachSocket(hostSock.adapter, {
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      token: created.data.participantToken,
    });
    hub.attachSocket(partSock.adapter, {
      roomId: joined.data.room.id,
      participantId: joined.data.participantId,
      token: joined.data.participantToken,
    });

    const fakeSecretKey = 'AIzaSyFakeSecretNeverBroadcast123456';
    hostSock.emit({
      type: 'research:submit_question',
      id: 'q_hub_1',
      text: 'შულხან არუხი ტვილაზე',
      userApiKey: fakeSecretKey,
    });
    await llmStarted;

    // Concurrent updates from both participants while AI is in flight
    partSock.emit({ type: 'research:add_argument', id: 'arg_hub_b', text: 'მონაწილის ხედვა' });
    hostSock.emit({ type: 'research:set_role', role: 'teacher' });
    await vi.waitFor(() => {
      const latest = hostSock
        .sent()
        .findLast((m) => m['type'] === 'research:state')?.['session'] as ChavrutaResearchSession | undefined;
      expect(latest?.aiRole).toBe('teacher');
      expect(latest?.participantArguments.map((a) => a.id)).toEqual(['arg_hub_b']);
    });

    resolveLlm('დასტური შულხან არუხი 120:1 [S1].');
    await vi.waitFor(() => {
      const latest = hostSock
        .sent()
        .findLast((m) => m['type'] === 'research:state')?.['session'] as ChavrutaResearchSession | undefined;
      expect(latest?.aiComments.map((c) => c.id)).toEqual(['q_hub_1']);
    });

    const hostFinal = hostSock
      .sent()
      .findLast((m) => m['type'] === 'research:state')?.['session'] as ChavrutaResearchSession;
    const partFinal = partSock
      .sent()
      .findLast((m) => m['type'] === 'research:state')?.['session'] as ChavrutaResearchSession;

    expect(hostFinal?.aiRole).toBe('teacher');
    expect(hostFinal?.participantArguments.map((a) => a.id)).toEqual(['arg_hub_b']);
    expect(hostFinal?.aiComments.map((c) => c.id)).toEqual(['q_hub_1']);
    expect(partFinal?.version).toBe(hostFinal?.version);
    expect(partFinal?.aiComments.map((c) => c.id)).toEqual(['q_hub_1']);

    // Verify userApiKey NEVER appears in any broadcast or persisted state
    expect(hostSock.sentRaw.join('')).not.toContain(fakeSecretKey);
    expect(partSock.sentRaw.join('')).not.toContain(fakeSecretKey);
    const persisted = await store.getRoomById(created.data.room.id);
    expect(JSON.stringify(persisted?.room.researchSession ?? {})).not.toContain(fakeSecretKey);
    expect(persisted?.room.researchSession?.participantArguments.map((a) => a.id)).toEqual(['arg_hub_b']);
  });
});
