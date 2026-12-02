'use strict';
// Patches applied to node_modules/@whiskeysockets/baileys before bridge.bundle.js is
// built (npm run build runs this first). Each patch is idempotent and fails loudly if
// the code it targets has changed, so an upgrade can never silently drop a fix.
//
// 1. Retry resend encrypted twice -> WhatsApp rejects it (error 479, "smax-invalid")
//    -> the contact's phone stays on "Waiting for this message".
//    When a phone cannot decrypt a message it asks for it again (retry receipt).
//    Baileys 7.0.0-rc14 pushes that device into the normal device fan-out AND encrypts
//    it again in the dedicated retry block, so the stanza carries the message twice.
//    Upstream: https://github.com/WhiskeySockets/Baileys/issues/2781 (fix from PR #2839,
//    not merged as of rc14). The fix: the retry device is encrypted once, in the retry
//    block, after making sure a session exists for it.
const fs = require('node:fs');
const path = require('node:path');

//
// 2. A resend request from one of OUR other devices (e.g. a Meta-hosted device, id 99)
//    can arrive without the "recipient" attribute. Baileys then resends with no chat
//    address and crashes ("Cannot destructure property 'user' of jidDecode(...)"), so
//    that device stays on "Waiting for this message". The bridge remembers where each
//    message it sent went; Baileys now asks it (config.resolveRetryDestination).
//
// 3. When a contact's phone cannot decrypt a message it asks for a resend. rc14 resent
//    with the SAME session the phone just failed on, and only rebuilt the session on a
//    second request if none had been rebuilt for that device in the last hour (and it
//    never passed the phone's MAC-error code, so its "recreate immediately" rule could
//    not fire). A broken session therefore stayed broken: every message showed
//    "Waiting for this message". Now any resend request rebuilds the session (fresh
//    key exchange) for that device first; resends per message stay capped by Baileys'
//    retry limit.
const socketDir = path.join(__dirname, '..', 'node_modules', '@whiskeysockets', 'baileys', 'lib', 'Socket');

function applyAll(fileName, mark, patches) {
  const file = path.join(socketDir, fileName);
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes(mark)) {
    console.log(`[patch-baileys] ${fileName}: already applied`);
    return;
  }
  for (const p of patches) {
    const count = src.split(p.from).length - 1;
    if (count !== 1) {
      console.error(`[patch-baileys] Cannot patch ${fileName}: expected 1 match, found ${count}. Baileys changed; review ${file}`);
      process.exit(1);
    }
    src = src.replace(p.from, p.to);
  }
  fs.writeFileSync(file, src);
  console.log(`[patch-baileys] ${fileName}: patched`);
}

const MARK = '/* chatly-patch: retry-resend-once */';
applyAll('messages-send.js', MARK, [
  {
    from: `        if (participant) {
            if (!isGroup && !isStatus) {
                additionalAttributes = { ...additionalAttributes, device_fanout: 'false' };
            }
            const { user, device } = jidDecode(participant.jid);
            devices.push({
                user,
                device,
                jid: participant.jid
            });
        }`,
    to: `        ${MARK}
        // A retry resend is encrypted once, in the isRetryResend block below. Adding the
        // device to the fan-out as well encrypted it twice and WhatsApp rejected it (479).
        if (participant && !isGroup && !isStatus) {
            additionalAttributes = { ...additionalAttributes, device_fanout: 'false' };
        }`
  },
  {
    from: `                    : encodeWAMessage(messageToSend);
                const { type, ciphertext: encryptedContent } = await signalRepository.encryptMessage({
                    data: encodedMessageToSend,
                    jid: participant.jid
                });`,
    to: `                    : encodeWAMessage(messageToSend);
                await assertSessions([participant.jid]);
                const { type, ciphertext: encryptedContent } = await signalRepository.encryptMessage({
                    data: encodedMessageToSend,
                    jid: participant.jid
                });`
  }
]);

applyAll('messages-recv.js', '/* chatly-patch: retry-destination */', [
  {
    from: `        const remoteJid = !isNodeFromMe || isJidGroup(attrs.from) ? attrs.from : attrs.recipient;`,
    to: `        /* chatly-patch: retry-destination */
        let remoteJid = !isNodeFromMe || isJidGroup(attrs.from) ? attrs.from : attrs.recipient;
        if (!remoteJid && attrs.type === 'retry' && isNodeFromMe && typeof config.resolveRetryDestination === 'function') {
            remoteJid = config.resolveRetryDestination(attrs.id) || remoteJid;
        }`
  }
]);

// 4. First message to a NEW contact (campaigns) was refused with error 463 and WhatsApp then
//    removed the linked device ("conflict: device_removed"), although the account itself was
//    fine (the phone could message new people). WhatsApp wants a privacy token (tctoken) on a
//    1:1 message; rc14 only issued ours AFTER sending, fire-and-forget, so every first message
//    went out without one. Now, when we hold no valid token for the contact, it is issued and
//    stored BEFORE the send (as WA Web does) and attached to that first message.
//    Reports: https://github.com/WhiskeySockets/Baileys/issues/2441 , #2698 , #2707 ;
//    same fix: https://github.com/rmyndharis/OpenWA/pull/1767
const TC_OLD_MARK = '/* chatly-patch: tctoken-before-first-send */';
const TC_MARK = '/* chatly-patch: tctoken-before-first-send-v2 */';
{
  const msFile = path.join(socketDir, 'messages-send.js');
  let msSrc = fs.readFileSync(msFile, 'utf8');
  if (msSrc.includes(TC_OLD_MARK) && !msSrc.includes(TC_MARK)) {
    msSrc = msSrc.replace(
      `${TC_OLD_MARK}
            let chatlyPreIssued = false;
            if (is1on1Send && !tcTokenBuffer?.length && !normalizeMessageContent(message)?.protocolMessage &&
                destinationJid !== PSA_WID && !isJidBot(destinationJid) && !isJidMetaAI(destinationJid)) {
                try {
                    const preIssueTs = unixTimestampSeconds();
                    const preGetPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping);
                    const preIssueJid = await resolveIssuanceJid(destinationJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, preGetPNForLID);
                    const preResult = await Promise.race([`,
      `${TC_MARK}
            let chatlyPreIssued = false;
            if (is1on1Send && !tcTokenBuffer?.length && !normalizeMessageContent(message)?.protocolMessage &&
                destinationJid !== PSA_WID && !isJidBot(destinationJid) && !isJidMetaAI(destinationJid)) {
                try {
                    const preIssueTs = unixTimestampSeconds();
                    const preGetPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping);
                    const preIssueJid = await resolveIssuanceJid(destinationJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, preGetPNForLID);
                    if (!isLidUser(preIssueJid)) {
                        logger.debug({ jid: destinationJid }, 'chatly: skipping pre-issue privacy token (no LID mapping)');
                    } else {
                    const preResult = await Promise.race([`
    ).replace(
      `                    chatlyPreIssued = true;
                    logger.debug({ jid: destinationJid, attached: !!tcTokenBuffer?.length }, 'chatly: privacy token issued before first send');
                }`,
      `                    chatlyPreIssued = true;
                    logger.debug({ jid: destinationJid, attached: !!tcTokenBuffer?.length }, 'chatly: privacy token issued before first send');
                    }
                }`
    );
    fs.writeFileSync(msFile, msSrc);
    console.log('[patch-baileys] messages-send.js: upgraded tctoken patch to v2');
  }
}
applyAll('messages-send.js', TC_MARK, [
  {
    from: `            if (tcTokenBuffer?.length && sock.serverProps.privacyTokenOn1to1) {`,
    to: `            ${TC_MARK}
            let chatlyPreIssued = false;
            if (is1on1Send && !tcTokenBuffer?.length && !normalizeMessageContent(message)?.protocolMessage &&
                destinationJid !== PSA_WID && !isJidBot(destinationJid) && !isJidMetaAI(destinationJid)) {
                try {
                    const preIssueTs = unixTimestampSeconds();
                    const preGetPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping);
                    const preIssueJid = await resolveIssuanceJid(destinationJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, preGetPNForLID);
                    if (!isLidUser(preIssueJid)) {
                        logger.debug({ jid: destinationJid }, 'chatly: skipping pre-issue privacy token (no LID mapping)');
                    } else {
                    const preResult = await Promise.race([
                        issuePrivacyTokens([preIssueJid], preIssueTs),
                        new Promise((_, reject) => setTimeout(() => reject(new Error('privacy token request timed out')), 8000))
                    ]);
                    await storeTcTokensFromIqResult({ result: preResult, fallbackJid: tcTokenJid, keys: authState.keys, getLIDForPN });
                    const preFresh = (await authState.keys.get('tctoken', [tcTokenJid]))[tcTokenJid];
                    const preIndexWrite = await buildMergedTcTokenIndexWrite(authState.keys, [tcTokenJid]);
                    await authState.keys.set({ tctoken: { [tcTokenJid]: { token: Buffer.alloc(0), ...preFresh, senderTimestamp: preIssueTs }, ...preIndexWrite } });
                    if (preFresh?.token?.length && !isTcTokenExpired(preFresh.timestamp)) tcTokenBuffer = preFresh.token;
                    chatlyPreIssued = true;
                    logger.debug({ jid: destinationJid, attached: !!tcTokenBuffer?.length }, 'chatly: privacy token issued before first send');
                    }
                }
                catch (err) {
                    logger.warn({ jid: destinationJid, err: err?.message }, 'chatly: privacy token issue before send failed');
                }
            }
            if (tcTokenBuffer?.length && sock.serverProps.privacyTokenOn1to1) {`
  },
  {
    from: `                shouldSendNewTcToken(existingTokenEntry?.senderTimestamp) &&
                !inFlightTcTokenIssuance.has(tcTokenJid)) {`,
    to: `                shouldSendNewTcToken(existingTokenEntry?.senderTimestamp) &&
                !chatlyPreIssued &&
                !inFlightTcTokenIssuance.has(tcTokenJid)) {`
  }
]);

applyAll('messages-recv.js', '/* chatly-patch: fresh-session-on-retry */', [
  {
    from: `        if (enableAutoSessionRecreation && messageRetryManager && retryCount > 1 && !injectedFromBundle) {`,
    to: `        /* chatly-patch: fresh-session-on-retry */
        if (enableAutoSessionRecreation && messageRetryManager && retryCount >= 1 && !injectedFromBundle) {`
  },
  {
    from: `                const result = messageRetryManager.shouldRecreateSession(participant, hasSession.exists);`,
    to: `                const result = { recreate: true, reason: hasSession.exists ? 'contact could not decrypt: fresh session for the resend' : 'no session' };`
  }
]);
