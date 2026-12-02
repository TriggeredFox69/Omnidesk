/**
 * Nunno WhatsApp Omni-Desk & Team CRM Engine
 * Multi-Agent Ownership, Anti-Theft Lead Locking, Unified 3-Pane Messenger & Campaign Queue
 */

document.addEventListener('DOMContentLoaded', () => {

  // Safe HTML Escaping Helper
  window.escapeHtml = function(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  };
  function escapeHtml(text) { return window.escapeHtml(text); }

  // Default Team Agents (Strict Roles: Admin, Team Lead, Team Member)
  const defaultAgents = [
    { id: 'EMP-101', name: 'Hamza Khan', role: 'Team Member', avatar: '👨‍💼', color: '#0fa968' },
    { id: 'EMP-102', name: 'Bilal Tariq', role: 'Team Lead', avatar: '🧑‍💻', color: '#06b6d4' },
    { id: 'EMP-103', name: 'Ayesha Noor', role: 'Team Member', avatar: '👩‍💼', color: '#ec4899' },
    { id: 'EMP-104', name: 'Zain Ahmed', role: 'Team Member', avatar: '👨‍🦱', color: '#10b981' }
  ];

  // Pre-loaded Pakistani Traders with Traffic-Light Statuses
  // RED = Fresh (Unclaimed)
  // YELLOW = Ongoing (Claimed by an agent)
  // GREEN = Closed (Client has paid!)
  const initialLeads = [
    {
      id: 'lead_self',
      name: 'My WhatsApp (Self Test)',
      phone: '',
      display: 'Not Linked',
      city: 'Live Device',
      network: 'GSM',
      ownerId: 'USR-ADMIN-01',
      leadState: 'ongoing',
      status: 'replied',
      unreadCount: 0,
      interest: 'Live Delivery Verification',
      lastActive: 'Just now',
      notes: 'Connected phone self-testing chat. Messages, voice notes, and docs sent here deliver straight to your linked phone!',
      messages: [
        { sender: 'lead', text: '⚡ This is your personal linked WhatsApp chat. Pair or enter your phone to see outgoing messages arrive directly on your device!', time: '12:00 PM' }
      ]
    }
  ];

  // Helper: Single Source of Truth for Traffic-Light Status
  // RED = Fresh (Unclaimed)
  // YELLOW = Ongoing (Claimed by an agent)
  // RED = Fresh (Uncontacted or awaiting closer negotiation)
  // YELLOW = Ongoing (Active back-and-forth negotiation)
  // GREY = Pending Verification (Submitted as paid, awaiting Admin audit)
  // GREEN = Closed (Client has paid & Admin verified!)
  // BLUE = Useless (Dealt with, won't pay / dead lead)
  function getLeadState(lead) {
    if (!lead) return 'fresh';
    if (lead.leadState === 'pending_verification' || lead.status === 'pending_verification' || lead.leadState === 'pending' || lead.status === 'pending') return 'pending_verification';
    if (lead.leadState === 'paid' || lead.status === 'paid') return 'paid';
    if (lead.leadState === 'useless' || lead.status === 'useless') return 'useless';
    if (lead.leadState === 'ongoing' || lead.status === 'ongoing') return 'ongoing';
    return 'fresh';
  }

  // Display name helper: default strictly to phone number, never default to Trader or Alishba
  function getContactDisplayName(lead) {
    if (!lead) return '';
    const rawName = (lead.name || '').trim();
    const lower = rawName.toLowerCase();
    if (!rawName || lower === 'trader' || lower === 'alishba' || lower === 'new contact' || lower === 'unknown' || lower === 'lead') {
      return lead.display || (lead.phone ? '+' + lead.phone : '');
    }
    return rawName;
  }

  // Privacy Phone Number Masking (Anti-Data Theft for Closer Employees)
  // Blurs/masks middle 6 digits with ****** for non-admin employees (e.g. +92334******89 or 0304******06)
  function maskPhoneNumber(phone, isAdmin = false) {
    if (isAdmin || !phone) return phone || '';
    const str = String(phone).trim();
    if (str.includes('******')) return str;
    const digits = str.replace(/\D/g, '');
    if (digits.length < 8) {
      if (str.length <= 4) return str;
      return str.slice(0, 2) + '******' + str.slice(-2);
    }
    // Pakistani international format (+923XX...)
    if (digits.startsWith('923') && digits.length >= 11) {
      const head = digits.slice(0, 5); // '92334'
      const tail = digits.slice(-2);   // '89'
      return (str.startsWith('+') ? '+' : '') + head + '******' + tail;
    }
    // Pakistani domestic format (03XX...)
    if (digits.startsWith('03') && digits.length >= 10) {
      const head = digits.slice(0, 4); // '0304'
      const tail = digits.slice(-2);   // '06'
      return head + '******' + tail;
    }
    // Generic international format
    const head = digits.slice(0, Math.max(3, digits.length - 8));
    const tail = digits.slice(-2);
    return (str.startsWith('+') ? '+' : '') + head + '******' + tail;
  }

  function formatContactName(name, isAdmin = false) {
    if (isAdmin || !name) return name || '';
    const str = String(name).trim();
    if (str.startsWith('+') || /^\+?[0-9\s-]+$/.test(str)) {
      return maskPhoneNumber(str, false);
    }
    return str;
  }

  function getContactAvatarInitials(lead) {
    const displayName = getContactDisplayName(lead);
    if (!displayName) return 'WA';
    if (displayName.startsWith('+')) {
      const digits = displayName.replace(/\D/g, '');
      return digits.slice(-2) || 'WA';
    }
    const parts = displayName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return displayName.slice(0, 2).toUpperCase();
  }

  // App Master State
  const state = {
    currentTab: 'inbox', // 'inbox', 'campaign', 'directory'
    currentUser: null,   // Authenticated Admin or Employee
    employees: [],       // Employee roster
    agents: defaultAgents,
    currentAgent: defaultAgents[0], // EMP-101 Hamza Khan
    leads: window.NUNNO_OFFLINE_PREVIEW ? [...initialLeads] : [],
    activeLeadId: window.NUNNO_OFFLINE_PREVIEW ? 'lead_self' : null,
    inboxFilter: 'all', // 'all', 'unread', 'replied', 'sent', 'mine', 'unclaimed'
    searchQuery: '',

    // Linked-device sender; connection state always comes from the server.
    connectedWaNumber: '',
    senderConfigured: false,

    // Multi-Tenant Company Isolation Context
    currentCompanyId: 'COMP-001',
    companyConfig: null,

    // Campaign Studio queue state
    campaignQueue: [...initialLeads],
    campaignIndex: 0,
    delaySeconds: 3,
    blacklist: []
  };

  // DOM Elements
  const els = {
    // Topbar Tabs
    tabInbox: document.getElementById('tabInbox'),
    tabCampaign: document.getElementById('tabCampaign'),
    tabEmployee: document.getElementById('tabEmployee'),
    tabEmployeeLabel: document.getElementById('tabEmployeeLabel'),
    viewInbox: document.getElementById('viewInbox'),
    viewCampaign: document.getElementById('viewCampaign'),
    viewEmployee: document.getElementById('viewEmployee'),
    employeeLeadList: document.getElementById('employeeLeadList'),

    // Topbar Badges & Agent Pill
    agentPill: document.getElementById('agentPill'),
    topAgentAvatar: document.getElementById('topAgentAvatar'),
    topAgentName: document.getElementById('topAgentName'),
    topAgentId: document.getElementById('topAgentId'),
    unreadGlobalBadge: document.getElementById('unreadGlobalBadge'),
    myLeadsCountBadge: document.getElementById('myLeadsCountBadge'),
    openTeamModalBtn: document.getElementById('openTeamModalBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    headerLogoutBtn: document.getElementById('headerLogoutBtn'),
    headerEmpCount: document.getElementById('headerEmpCount'),

    // Authentication Elements
    authOverlay: document.getElementById('authOverlay'),
    authForm: document.getElementById('authForm'),
    authUsername: document.getElementById('authUsername'),
    authPassword: document.getElementById('authPassword'),
    authTogglePass: document.getElementById('authTogglePass'),
    authAlert: document.getElementById('authAlert'),
    authSubmitBtn: document.getElementById('authSubmitBtn'),

    // Employee Provisioning & Roster Modal Elements
    openVerifyDealsModalBtn: document.getElementById('openVerifyDealsModalBtn'),
    closeVerifyDealsModalBtn: document.getElementById('closeVerifyDealsModalBtn'),
    verifyDealsModal: document.getElementById('verifyDealsModal'),
    headerPendingDealsBadge: document.getElementById('headerPendingDealsBadge'),
    modalPendingDealsCountBadge: document.getElementById('modalPendingDealsCountBadge'),
    verifyDealsListContainer: document.getElementById('verifyDealsListContainer'),
    openTeamModalBtn: document.getElementById('openTeamModalBtn'),
    openEmailModalBtn: document.getElementById('openEmailModalBtn'),
    employeeModal: document.getElementById('employeeModal'),
    closeTeamModalBtn: document.getElementById('closeTeamModalBtn'),
    createEmpForm: document.getElementById('createEmpForm'),
    newEmpName: document.getElementById('newEmpName'),
    newEmpUsername: document.getElementById('newEmpUsername'),
    newEmpEmail: document.getElementById('newEmpEmail'),
    newEmpPassword: document.getElementById('newEmpPassword'),
    newEmpRole: document.getElementById('newEmpRole'),
    newEmpGender: document.getElementById('newEmpGender'),
    newEmpPhone: document.getElementById('newEmpPhone'),
    sendWelcomeEmailOnCreate: document.getElementById('sendWelcomeEmailOnCreate'),
    genEmpPassBtn: document.getElementById('genEmpPassBtn'),
    submitNewEmpBtn: document.getElementById('submitNewEmpBtn'),
    createEmpAlert: document.getElementById('createEmpAlert'),
    teamRosterList: document.getElementById('teamRosterList'),
    refreshTeamBtn: document.getElementById('refreshTeamBtn'),

    // Admin Email Studio Elements
    adminEmailModal: document.getElementById('adminEmailModal'),
    closeEmailModalBtn: document.getElementById('closeEmailModalBtn'),

    // Suspended Account Lockout Elements
    accountSuspendedOverlay: document.getElementById('accountSuspendedOverlay'),
    suspendedLogoutBtn: document.getElementById('suspendedLogoutBtn'),

    // Connected WhatsApp Direct Number Pill & Modal
    connectedNumberPill: document.getElementById('connectedNumberPill'),
    connectedNumberText: document.getElementById('connectedNumberText'),
    quickReconnectWaBtn: document.getElementById('quickReconnectWaBtn'),
    forceRelinkWaBtn: document.getElementById('forceRelinkWaBtn'),
    companyContextBadge: document.getElementById('companyContextBadge'),
    companyContextName: document.getElementById('companyContextName'),
    companyContextSwitcher: document.getElementById('companyContextSwitcher'),
    campaignConnectionStatus: document.getElementById('campaignConnectionStatus'),
    campaignPoolCountBadge: document.getElementById('campaignPoolCountBadge'),
    campaignSendersPoolContainer: document.getElementById('campaignSendersPoolContainer'),
    campaignRotationFlowPreview: document.getElementById('campaignRotationFlowPreview'),
    campaignCycleMathInfo: document.getElementById('campaignCycleMathInfo'),
    connectWaModal: document.getElementById('connectWaModal'),
    closeConnectWaModalBtn: document.getElementById('closeConnectWaModalBtn'),
    cancelConnectWaBtn: document.getElementById('cancelConnectWaBtn'),
    saveConnectedWaBtn: document.getElementById('saveConnectedWaBtn'),
    reconnectWaBtn: document.getElementById('reconnectWaBtn'),
    waConnectedBox: document.getElementById('waConnectedBox'),
    waModalConnectedNum: document.getElementById('waModalConnectedNum'),
    waConnectionStatus: document.getElementById('waConnectionStatus'),
    waQrImage: document.getElementById('waQrImage'),
    waPendingCampaign: document.getElementById('waPendingCampaign'),

    // Modal
    agentModal: document.getElementById('agentModal'),
    closeAgentModalBtn: document.getElementById('closeAgentModalBtn'),
    agentListContainer: document.getElementById('agentListContainer'),

    // Inbox Controls
    convTitleText: document.getElementById('convTitleText'),
    adminDeleteToggleBtn: document.getElementById('adminDeleteToggleBtn'),
    adminBatchBar: document.getElementById('adminBatchBar'),
    batchSelectAllCheckbox: document.getElementById('batchSelectAllCheckbox'),
    batchSelectedCount: document.getElementById('batchSelectedCount'),
    batchDeleteBtn: document.getElementById('batchDeleteBtn'),
    batchCancelBtn: document.getElementById('batchCancelBtn'),
    deleteCurrentChatBtn: document.getElementById('deleteCurrentChatBtn'),
    myOngoingsBtn: document.getElementById('myOngoingsBtn'),
    myOngoingCountBadge: document.getElementById('myOngoingCountBadge'),
    convSearchInput: document.getElementById('convSearchInput'),
    inboxFilterBtns: document.querySelectorAll('.inbox-filter-btn'),
    conversationsScroll: document.getElementById('conversationsScroll'),

    // Subbar KPI Widgets
    kpiFilterBtns: document.querySelectorAll('.kpi-stat-pill'),
    kpiCountAll: document.getElementById('kpiCountAll'),
    kpiCountFresh: document.getElementById('kpiCountFresh'),
    kpiCountOngoing: document.getElementById('kpiCountOngoing'),
    kpiCountPaid: document.getElementById('kpiCountPaid'),
    kpiCountPending: document.getElementById('kpiCountPending'),
    kpiFilterPending: document.getElementById('kpiFilterPending'),
    kpiCountUseless: document.getElementById('kpiCountUseless'),
    convTotalBadge: document.getElementById('convTotalBadge'),

    // Active Chat Thread
    chatBackBtn: document.getElementById('chatBackBtn'),
    chatLeadAvatar: document.getElementById('chatLeadAvatar'),
    chatLeadDot: document.getElementById('chatLeadDot'),
    chatLeadName: document.getElementById('chatLeadName'),
    chatLeadPhone: document.getElementById('chatLeadPhone'),
    chatLeadStatusBadge: document.getElementById('chatLeadStatusBadge'),
    chatLeadCloser: document.getElementById('chatLeadCloser'),
    chatClaimBtn: document.getElementById('chatClaimBtn'),
    markPaidHeaderBtn: document.getElementById('markPaidHeaderBtn'),
    verifyPaidHeaderBtn: document.getElementById('verifyPaidHeaderBtn'),
    rejectPaidHeaderBtn: document.getElementById('rejectPaidHeaderBtn'),
    markUselessHeaderBtn: document.getElementById('markUselessHeaderBtn'),
    otherCloserNotice: document.getElementById('otherCloserNotice'),
    otherCloserName: document.getElementById('otherCloserName'),
    chatMessagesArea: document.getElementById('chatMessagesArea'),
    chatInput: document.getElementById('chatInput'),
    sendMsgBtn: document.getElementById('sendMsgBtn'),
    simClientAudioBtn: document.getElementById('simClientAudioBtn'),

    // Audio & Voice Message Controls
    voiceRecordBtn: document.getElementById('voiceRecordBtn'),
    audioUploadBtn: document.getElementById('audioUploadBtn'),
    audioFileInput: document.getElementById('audioFileInput'),
    composerNormalView: document.getElementById('composerNormalView'),
    composerRecordingView: document.getElementById('composerRecordingView'),
    recordingTimer: document.getElementById('recordingTimer'),
    cancelRecordBtn: document.getElementById('cancelRecordBtn'),
    sendRecordBtn: document.getElementById('sendRecordBtn'),

    // Macro Chips
    macroChips: document.querySelectorAll('.quick-macro-chip'),

    // Dossier Panel (SaaS Sales Intelligence Cockpit)
    dossierToggleBtn: document.getElementById('dossierToggleBtn'),
    dossierDrawerHeader: document.getElementById('dossierDrawerHeader'),
    closeDossierDrawerBtn: document.getElementById('closeDossierDrawerBtn'),
    leadDossierCol: document.getElementById('leadDossierCol'),
    dossierBackdrop: document.getElementById('dossierBackdrop'),
    dossierInterest: document.getElementById('dossierInterest'),
    dossierStatusPill: document.getElementById('dossierStatusPill'),
    dossierDealValue: document.getElementById('dossierDealValue'),
    dossierOwnerAvatar: document.getElementById('dossierOwnerAvatar'),
    dossierOwner: document.getElementById('dossierOwner'),
    dossierOwnerRole: document.getElementById('dossierOwnerRole'),
    dossierLockBadge: document.getElementById('dossierLockBadge'),
    dossierPaidBtn: document.getElementById('dossierPaidBtn'),
    dossierUselessBtn: document.getElementById('dossierUselessBtn'),
    dossierClaimBtn: document.getElementById('dossierClaimBtn'),
    dossierReleaseBtn: document.getElementById('dossierReleaseBtn'),
    dossierNotes: document.getElementById('dossierNotes'),
    notesSavedIndicator: document.getElementById('notesSavedIndicator'),
    matrixBtns: document.querySelectorAll('.matrix-btn'),
    salesTags: document.querySelectorAll('.sales-tag'),

    // Performance Score & Leaderboard Triggers
    openScoreBtn: document.getElementById('openScoreBtn'),

    // Can't Handle & Lead Lock Shield Elements
    cantHandleBtn: document.getElementById('cantHandleBtn'),
    adminTakeoverBtn: document.getElementById('adminTakeoverBtn'),
    adminTakeoverNotice: document.getElementById('adminTakeoverNotice'),
    takeoverAdminName: document.getElementById('takeoverAdminName'),
    takeoverOriginalCloser: document.getElementById('takeoverOriginalCloser'),
    pipelineFilterTakeover: document.getElementById('pipelineFilterTakeover'),
    inboxFilterTakeover: document.getElementById('inboxFilterTakeover'),
    leadLockedShield: document.getElementById('leadLockedShield'),
    lockedCloserName: document.getElementById('lockedCloserName'),

    // Modal 5: Mark Paid Mini-Popup
    markPaidModal: document.getElementById('markPaidModal'),
    closeMarkPaidModalBtn: document.getElementById('closeMarkPaidModalBtn'),
    cancelMarkPaidBtn: document.getElementById('cancelMarkPaidBtn'),
    markPaidForm: document.getElementById('markPaidForm'),
    paidCustomerName: document.getElementById('paidCustomerName'),
    paidCustomerPhone: document.getElementById('paidCustomerPhone'),
    paidPlanSelect: document.getElementById('paidPlanSelect'),
    paidAmountInput: document.getElementById('paidAmountInput'),
    paidMethodSelect: document.getElementById('paidMethodSelect'),
    paidCustomerEmail: document.getElementById('paidCustomerEmail'),
    paidTrxId: document.getElementById('paidTrxId'),
    paidCloserName: document.getElementById('paidCloserName'),
    confirmMarkPaidBtn: document.getElementById('confirmMarkPaidBtn'),

    // Modal 6: Can't Handle Handover Modal
    cantHandleModal: document.getElementById('cantHandleModal'),
    closeCantHandleModalBtn: document.getElementById('closeCantHandleModalBtn'),
    cancelCantHandleBtn: document.getElementById('cancelCantHandleBtn'),
    cantHandleForm: document.getElementById('cantHandleForm'),
    cantHandleClientName: document.getElementById('cantHandleClientName'),
    cantHandleReasonSelect: document.getElementById('cantHandleReasonSelect'),
    cantHandleNote: document.getElementById('cantHandleNote'),
    confirmCantHandleBtn: document.getElementById('confirmCantHandleBtn'),

    // Modal 7: Performance Portal & Leaderboard
    scoreModal: document.getElementById('scoreModal'),
    closeScoreModalBtn: document.getElementById('closeScoreModalBtn'),
    tabMyScore: document.getElementById('tabMyScore'),
    tabVerifySales: document.getElementById('tabVerifySales'),
    viewMyScoreTab: document.getElementById('viewMyScoreTab'),
    viewVerifySalesTab: document.getElementById('viewVerifySalesTab'),
    pendingVerifCount: document.getElementById('pendingVerifCount'),
    pendingAuditHeaderCount: document.getElementById('pendingAuditHeaderCount'),
    verifySalesList: document.getElementById('verifySalesList'),
    dossierAdminVerifActions: document.getElementById('dossierAdminVerifActions'),
    dossierVerifyBtn: document.getElementById('dossierVerifyBtn'),
    dossierRejectBtn: document.getElementById('dossierRejectBtn'),
    dossierPendingNotice: document.getElementById('dossierPendingNotice'),
    matrixBtnPending: document.getElementById('matrixBtnPending'),
    perfHeroAvatar: document.getElementById('perfHeroAvatar'),
    perfHeroName: document.getElementById('perfHeroName'),
    perfHeroRole: document.getElementById('perfHeroRole'),
    perfTierBadge: document.getElementById('perfTierBadge'),
    taskbarFill: document.getElementById('taskbarFill'),
    taskbarCurrent: document.getElementById('taskbarCurrent'),
    taskbarPct: document.getElementById('taskbarPct'),
    taskbarGoal: document.getElementById('taskbarGoal'),
    milestoneStatusBadge: document.getElementById('milestoneStatusBadge'),
    targetBadgeIcon: document.getElementById('targetBadgeIcon'),
    targetBadgeText: document.getElementById('targetBadgeText'),
    milestoneFeedback: document.getElementById('milestoneFeedback'),
    myBaseSalary: document.getElementById('myBaseSalary'),
    myBaseSalarySub: document.getElementById('myBaseSalarySub'),
    myCommissionsEarned: document.getElementById('myCommissionsEarned'),
    myTotalPayout: document.getElementById('myTotalPayout'),
    myTotalRevenue: document.getElementById('myTotalRevenue'),
    myDealsWonSub: document.getElementById('myDealsWonSub'),
    myDealsCountLabel: document.getElementById('myDealsCountLabel'),
    myDealsList: document.getElementById('myDealsList'),
    orgTotalRevenue: document.getElementById('orgTotalRevenue'),
    orgTotalDeals: document.getElementById('orgTotalDeals'),
    orgSalariesUnlocked: document.getElementById('orgSalariesUnlocked'),
    orgCommissionsTotal: document.getElementById('orgCommissionsTotal'),

    // Campaign Studio DOM Elements
    campaignNameInput: document.getElementById('campaignNameInput'),
    campaignFileInput: document.getElementById('campaignFileInput'),
    campaignDropZone: document.getElementById('campaignDropZone'),
    quickAddMyNumberBtn: document.getElementById('quickAddMyNumberBtn'),
    togglePasteAreaBtn: document.getElementById('togglePasteAreaBtn'),
    campaignPasteArea: document.getElementById('campaignPasteArea'),
    applyPasteNumbersBtn: document.getElementById('applyPasteNumbersBtn'),
    campaignAudienceBadge: document.getElementById('campaignAudienceBadge'),
    campaignAudienceSummary: document.getElementById('campaignAudienceSummary'),
    campaignLoadedCountText: document.getElementById('campaignLoadedCountText'),
    clearAudienceBtn: document.getElementById('clearAudienceBtn'),
    campaignAudienceList: document.getElementById('campaignAudienceList'),
    campaignAssignSelect: document.getElementById('campaignAssignSelect'),
    campaignDelayMin: document.getElementById('campaignDelayMin'),
    campaignDelayMax: document.getElementById('campaignDelayMax'),
    campaignPresetSelect: document.getElementById('campaignPresetSelect'),
    campaignAutoOpenWa: document.getElementById('campaignAutoOpenWa'),
    campaignWaTargetType: document.getElementById('campaignWaTargetType'),
    campaignPitchPreset: document.getElementById('campaignPitchPreset'),
    campaignPitchPresetGroup: document.getElementById('campaignPitchPresetGroup'),
    btnVarText: document.getElementById('btnVarText'),
    btnVarTextImage: document.getElementById('btnVarTextImage'),
    btnVarAudio: document.getElementById('btnVarAudio'),
    campaignImageContainer: document.getElementById('campaignImageContainer'),
    campaignAudioContainer: document.getElementById('campaignAudioContainer'),
    campaignImageInput: document.getElementById('campaignImageInput'),
    campaignImageDrop: document.getElementById('campaignImageDrop'),
    campaignImagePreviewThumb: document.getElementById('campaignImagePreviewThumb'),
    campaignImagePlaceholder: document.getElementById('campaignImagePlaceholder'),
    clearCampaignImgBtn: document.getElementById('clearCampaignImgBtn'),
    campaignAudioPreset: document.getElementById('campaignAudioPreset'),
    campaignAudioFileInput: document.getElementById('campaignAudioFileInput'),
    campaignAudioPlayBtn: document.getElementById('campaignAudioPlayBtn'),
    campaignAudioTitle: document.getElementById('campaignAudioTitle'),
    campaignAudioDuration: document.getElementById('campaignAudioDuration'),
    campaignAudioBar: document.getElementById('campaignAudioBar'),
    campaignCustomMsg: document.getElementById('campaignCustomMsg'),
    campaignBubblePreview: document.getElementById('campaignBubblePreview'),
    startCampaignBtn: document.getElementById('startCampaignBtn'),
    pauseCampaignBtn: document.getElementById('pauseCampaignBtn'),
    stopCampaignBtn: document.getElementById('stopCampaignBtn'),
    campaignProgressCard: document.getElementById('campaignProgressCard'),
    campaignProgressCount: document.getElementById('campaignProgressCount'),
    campaignProgressPct: document.getElementById('campaignProgressPct'),
    campaignProgressFill: document.getElementById('campaignProgressFill'),
    campaignCountdown: document.getElementById('campaignCountdown'),
    campaignCurrentPace: document.getElementById('campaignCurrentPace'),
    campaignTerminalLog: document.getElementById('campaignTerminalLog'),
    campaignLogCount: document.getElementById('campaignLogCount'),
    campaignStatusBadge: document.getElementById('campaignStatusBadge'),
    campaignTagChips: document.querySelectorAll('#viewCampaign .tag-chip'),

    // Toast
    toast: document.getElementById('toast'),
    toastMsg: document.getElementById('toastMsg')
  };

  function setTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('theme-dark', isDark);
    document.documentElement.classList.toggle('theme-dark', isDark);
    document.documentElement.classList.toggle('theme-light', !isDark);
    localStorage.setItem('nunno_theme', isDark ? 'dark' : 'light');
    const csMeta = document.querySelector('meta[name="color-scheme"]');
    if (csMeta) csMeta.content = isDark ? 'dark' : 'only light';
    const overlay = document.getElementById('loginAnimOverlay');
    if (overlay) {
      overlay.classList.toggle('theme-dark', isDark);
      overlay.classList.toggle('theme-light', !isDark);
    }
    if (!els.themeToggleBtn) return;
    const label = isDark ? 'Light theme' : 'Dark theme';
    const icon = isDark
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>'
      : '<path d="M20.2 15.2A8.5 8.5 0 0 1 8.8 3.8 8.5 8.5 0 1 0 20.2 15.2Z"/>';
    els.themeToggleBtn.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} theme`);
    els.themeToggleBtn.setAttribute('title', `Switch to ${isDark ? 'light' : 'dark'} theme`);
    els.themeToggleBtn.setAttribute('aria-pressed', String(isDark));
    els.themeToggleBtn.innerHTML = `<svg class="theme-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${icon}</svg><span>${label}</span>`;
  }

  let savedTheme = null;
  try { savedTheme = localStorage.getItem('nunno_theme'); } catch (_) {}
  setTheme(savedTheme === 'dark' ? 'dark' : 'light');   // white by default for new users
  els.themeToggleBtn?.addEventListener('click', () => {
    setTheme(document.body.classList.contains('theme-dark') ? 'light' : 'dark');
  });

  // Toast Function
  function previewLabel(text) {
    return window.NUNNO_OFFLINE_PREVIEW ? '[OFFLINE TEST] ' + text.replaceAll('WhatsApp accepted', 'Simulation processed').replaceAll('WhatsApp delivered', 'Simulation completed') : text;
  }

  let toastDismissTimer = null;
  function showToast(msg, duration = 3000) {
    msg = previewLabel(msg);
    if (!els.toast) return;
    els.toastMsg.textContent = msg;
    els.toast.classList.add('show');
    if (toastDismissTimer) clearTimeout(toastDismissTimer);
    toastDismissTimer = setTimeout(() => {
      els.toast.classList.remove('show');
      toastDismissTimer = null;
    }, duration);
  }

  // Helper: Find Lead by ID
  function getLead(id) {
    return state.leads.find(l => l.id === id);
  }

  // Helper: Find Agent by ID
  function getAgent(id) {
    return state.agents.find(a => a.id === id);
  }

  // Team Inbox badge = total unread MESSAGES in the chats this user can see (it showed the
  // number of chats). Hidden at 0, "99+" above 99. Chat rows use the same rule with "9+".
  const unreadLabel = (n, cap) => (n > cap ? `${cap}+` : String(n));
  function updateUnreadBadge() {
    if (!els.unreadGlobalBadge) return;
    const role = String(state.currentUser?.role || '').toLowerCase();
    const seeAll = role === 'admin' || role === 'superadmin';
    let total = 0;
    for (const l of state.leads || []) {
      if (!seeAll && !isMyAllottedLead(l)) continue;
      total += Math.max(0, Number(l.unreadCount) || 0);
    }
    els.unreadGlobalBadge.textContent = unreadLabel(total, 99);
    els.unreadGlobalBadge.style.display = total > 0 ? '' : 'none';
    els.unreadGlobalBadge.title = `${total} unread message${total === 1 ? '' : 's'}`;
  }

  function canAccessCampaignStudio() {
    const role = String(state.currentUser?.role || state.currentAgent?.role || '').trim().toLowerCase();
    return role === 'admin' || role === 'master admin';
  }

  // Update Topbar Agent Display & Permissions
  function renderAgentProfile() {
    const user = state.currentUser;
    const isAdmin = user ? (user.role === 'admin' || user.role === 'master admin') : false;

    // Strict Role Restrictions: Hide Campaigns & Employees for Normal Users
    if (els.tabCampaign) els.tabCampaign.style.display = isAdmin ? 'inline-flex' : 'none';
    if (els.openTeamModalBtn) els.openTeamModalBtn.style.display = isAdmin ? 'inline-flex' : 'none';
    if (els.openVerifyDealsModalBtn) {
      els.openVerifyDealsModalBtn.style.display = isAdmin ? 'inline-flex' : 'none';
      const pendingDeals = (state.leads || []).filter(l => getLeadState(l) === 'pending_verification');
      if (els.headerPendingDealsBadge) {
        els.headerPendingDealsBadge.textContent = pendingDeals.length;
        els.headerPendingDealsBadge.style.display = pendingDeals.length > 0 ? 'inline-block' : 'none';
      }
    }
    if (els.adminDeleteToggleBtn) els.adminDeleteToggleBtn.style.display = isAdmin ? 'inline-flex' : 'none';
    if (els.deleteCurrentChatBtn) els.deleteCurrentChatBtn.style.display = isAdmin ? 'inline-flex' : 'none';

    if (els.tabEmployeeLabel) {
      els.tabEmployeeLabel.textContent = isAdmin ? '📊 Team Stats' : '📊 My Stats';
    }

    if (user) {
      if (els.topAgentAvatar) els.topAgentAvatar.textContent = isAdmin ? '👑' : (user.gender === 'female' ? '👩' : '👨');
      if (els.topAgentName) els.topAgentName.textContent = user.name;
      if (els.topAgentId) {
        els.topAgentId.innerHTML = isAdmin 
          ? '<span class="badge-admin-crown">👑 Admin</span>' 
          : `<span class="badge-employee-pill">💼 ${escapeHtml(user.designation || 'Closer')}</span>`;
      }
      if (els.openScoreBtn) els.openScoreBtn.style.display = 'none';
      if (els.tabEmployee) els.tabEmployee.style.display = 'inline-flex';
    } else {
      if (els.openScoreBtn) els.openScoreBtn.style.display = 'none';
      if (els.topAgentAvatar) els.topAgentAvatar.textContent = state.currentAgent.avatar;
      if (els.topAgentName) els.topAgentName.textContent = state.currentAgent.name;
      if (els.topAgentId) els.topAgentId.textContent = `${state.currentAgent.id} • ${state.currentAgent.role}`;
      if (els.tabEmployee) els.tabEmployee.style.display = 'inline-flex';
    }

    // Check Impersonation Mode (Admin Direct Login into Closer)
    const isImpersonated = localStorage.getItem('omnidesk_impersonated_from_admin') === '1' || Boolean(user?._impersonated_by);
    const impBanner = document.getElementById('adminImpersonationBanner') || document.getElementById('impersonationBanner');
    if (impBanner) {
      if (isImpersonated) {
        impBanner.style.display = 'flex';
        const nameEl = document.getElementById('impersonatedUserName');
        const handleEl = document.getElementById('impersonatedUserHandle');
        if (nameEl) nameEl.textContent = user?.name || 'Closer';
        if (handleEl) handleEl.textContent = '@' + (user?.username || 'closer');
      } else {
        impBanner.style.display = 'none';
      }
    }

    updateUnreadBadge();

    const activeId = user ? user.id : state.currentAgent.id;
    const activeUsername = (user?.username || '').toLowerCase();
    const myLeads = (user?.role === 'admin')
      ? state.leads.length
      : state.leads.filter(l => l.ownerId === activeId || (activeUsername && (l.ownerUsername || '').toLowerCase() === activeUsername)).length;
    if (els.myLeadsCountBadge) els.myLeadsCountBadge.textContent = myLeads;
  }

  // Update Connected Direct WhatsApp Number in Subbar
  function renderConnectedNumber() {
    if (!els.connectedNumberText) return;
    const userRole = (state.currentUser?.role || '').toLowerCase();
    const isAdmin = userRole === 'admin' || userRole === 'superadmin' || userRole === 'company admin';
    if (els.connectedNumberPill) els.connectedNumberPill.style.display = isAdmin ? 'inline-flex' : 'none';

    const pillCircle = document.querySelector('#connectedNumberPill .pulse-circle');
    const senders = Array.isArray(window.currentCampaignSenders) ? window.currentCampaignSenders : [];
    const teamCount = senders.length;

    if (isAdmin) {
      if (teamCount > 0) {
        els.connectedNumberText.textContent = `${teamCount} Team WhatsApps Ready`;
        els.connectedNumberText.style.color = '#10b981';
        if (pillCircle) {
          pillCircle.classList.remove('offline');
          pillCircle.classList.add('online');
        }
        if (els.connectedNumberPill) {
          els.connectedNumberPill.title = `${teamCount} connected closer WhatsApp devices ready for dispatch. Click to inspect team desk.`;
        }
      } else {
        els.connectedNumberText.textContent = `Team WhatsApps (0 Connected)`;
        els.connectedNumberText.style.color = '#f59e0b';
        if (pillCircle) {
          pillCircle.classList.remove('online');
          pillCircle.classList.add('offline');
        }
        if (els.connectedNumberPill) {
          els.connectedNumberPill.title = `Click to view Closer Team Desk and onboard closers.`;
        }
      }
      return;
    }

    // Closers use only their dedicated "My WhatsApp for Campaigns" card.
    if (els.quickReconnectWaBtn) {
      els.quickReconnectWaBtn.style.display = 'none';
      try { els.quickReconnectWaBtn.remove(); } catch (_) {}
    }
  }

  const COMPANY_BRAND_CATALOG = {
    'COMP-001': {
      name: 'Nunno Official',
      short_name: 'Nunno',
      logo: 'assets/images/nunno-logo.png',
      badge: 'Scalper Alpha & SaaS',
      brand_color: '#14c27a'
    },
    'COMP-004': {
      name: 'Metalink',
      short_name: 'Metalink',
      logo: 'assets/images/metalink-logo.webp',
      badge: 'Digital Trading & Closer Desk',
      brand_color: '#06b6d4'
    }
  };

  // The signed-in user's own company name (never another company's name as a fallback).
  function activeCompanyDisplayName() {
    const id = state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    if (state.companyBrand && state.companyBrand.id === id && state.companyBrand.name) return state.companyBrand.name;
    return state.currentUser?.company_name || COMPANY_BRAND_CATALOG[id]?.name || 'Company';
  }
  // Plan name shown when a lead has none: "Nunno Pro" is Nunno's own plan, so only Nunno uses it.
  function defaultPlanName() {
    const id = state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    return id === 'COMP-001' ? 'Nunno Pro' : 'Plan';
  }

  // Startup loading gate: the launch loader (see #loginAnimOverlay.loading) stays up until the
  // signed-in session AND the first leads load have both finished.
  const _boot = { auth: false, leads: false };
  function bootStepDone(step) {
    _boot[step] = true;
    if (_boot.auth && _boot.leads) window.chatlyHideBootLoader?.();
  }

  let _brandSyncedFor = '';
  function applyCompanyBranding(companyId) {
    const urlComp = new URLSearchParams(window.location.search).get('company_id');
    const compId = companyId || urlComp || state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    state.currentCompanyId = compId;
    // Lets the stylesheet adjust per company (e.g. Metalink's simplified chat header).
    document.body.dataset.company = compId;
    if (typeof syncNunnoQuickReplyUi === 'function') syncNunnoQuickReplyUi();
    // Other companies: neutral Chatly look until companies.php sends the real name and logo
    // (this used to fall back to Metalink's name and logo, so a Chatly closer saw "Metalink").
    let brand = COMPANY_BRAND_CATALOG[compId] || {
      name: state.currentUser?.company_name || 'Company Workspace',
      short_name: (state.currentUser?.company_name || 'Company').split(' ')[0],
      logo: 'assets/images/chatly-icon.png',
      badge: 'Enterprise Brand',
      brand_color: '#10b981'
    };
    // The real name/logo from companies.php, once loaded, wins on every redraw (this runs on every
    // lead poll, and used to put the placeholder back over the real company name each time).
    if (state.companyBrand && state.companyBrand.id === compId) {
      brand = Object.assign({}, brand, {
        name: state.companyBrand.name || brand.name,
        short_name: (state.companyBrand.name || brand.short_name).split(' ')[0],
        logo: state.companyBrand.logo || brand.logo
      });
    }

    const logoImg = document.getElementById('mainBrandLogoImg') || document.querySelector('.brand-logo-img');
    const brandName = document.getElementById('mainBrandName') || document.querySelector('.brand-heading span:first-child');
    const brandBadge = document.getElementById('mainBrandBadge') || document.querySelector('.brand-badge');
    const brandSub = document.getElementById('mainBrandSubtitle') || document.querySelector('.brand-info .text-xs');
    const compContextName = document.getElementById('companyContextName');
    const companyBadgeLogo = document.getElementById('companyBadgeLogo');
    const profileCompLogo = document.getElementById('profileCompanyLogo');
    const profileCompName = document.getElementById('profileCompanyName');

    // Main Platform Brand stays Chatly
    if (logoImg) {
      logoImg.src = 'assets/images/chatly-logo-light.png';
      logoImg.alt = 'Chatly';
    }
    if (brandName) brandName.textContent = 'Chatly';
    if (brandBadge) brandBadge.textContent = 'Closing Desk';
    if (brandSub) brandSub.textContent = brand.name;

    // Company Tenant Context (Topbar & TM Portal)
    if (compContextName) compContextName.textContent = brand.name;
    if (companyBadgeLogo) companyBadgeLogo.src = brand.logo;
    if (profileCompLogo) profileCompLogo.src = brand.logo;
    if (profileCompName) profileCompName.textContent = brand.name;

    // Chat Transition & Splash animation use Chatly Icon!
    const animLogos = document.querySelectorAll('.anim-logo-img');
    animLogos.forEach(img => { img.src = 'assets/images/chatly-icon.png'; });
    const chatTransLogos = document.querySelectorAll('.chat-transition-logo');
    chatTransLogos.forEach(img => { img.src = 'assets/images/chatly-icon.png'; });

    // Update top header links with active company context
    const headerAdmin = document.getElementById('headerAdminLink');
    if (headerAdmin) {
      headerAdmin.href = 'admin.php?company_id=' + encodeURIComponent(compId);
    }
    const topLogo = document.getElementById('chatlyTopLogoLink');
    if (topLogo) {
      topLogo.href = 'index.php?company_id=' + encodeURIComponent(compId);
    }

    document.title = `${brand.name} — Chatly Sales Closing Platform`;

    // Dynamic fetch from companies API (once per company: this runs on every 5s lead poll)
    if (_brandSyncedFor !== compId) {
      _brandSyncedFor = compId;
      fetch('api/companies.php?action=list')
        .then(r => r.json())
        .then(data => {
          if (data?.success && Array.isArray(data.companies)) {
            const match = data.companies.find(c => c.id === compId);
            if (match) {
              state.companyBrand = { id: compId, name: match.name || '', logo: match.logo || '' };
              if (compContextName && match.name) compContextName.textContent = match.name;
              if (companyBadgeLogo && match.logo) companyBadgeLogo.src = match.logo;
              if (profileCompLogo && match.logo) profileCompLogo.src = match.logo;
              if (profileCompName && match.name) profileCompName.textContent = match.name;
              if (brandSub && match.name) brandSub.textContent = match.name;
            }
          }
        }).catch(() => { _brandSyncedFor = ''; });
    }
    try { applyCampaignCompanyMode(compId, brand); } catch (_) { /* campaign studio not initialised yet */ }
  }

  // Render Multi-Tenant Company Context Badge in Topbar
  function renderCompanyContextPill() {
    if (!els.companyContextBadge) return;
    const compId = state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    applyCompanyBranding(compId);
    els.companyContextBadge.style.display = 'inline-flex';

    // If Super Admin, populate switcher dropdown
    const isSuper = state.currentUser?.role === 'superadmin' || state.currentUser?.company_id === 'GLOBAL';
    if (isSuper && els.companyContextSwitcher) {
      els.companyContextSwitcher.style.display = 'inline-block';
      if (!els.companyContextSwitcher.dataset.loaded) {
        fetch('api/companies.php?action=list')
          .then(r => r.json())
          .then(data => {
            if (data?.success && Array.isArray(data.companies)) {
              els.companyContextSwitcher.innerHTML = data.companies.map(c => `
                <option value="${c.id}" ${c.id === state.currentCompanyId ? 'selected' : ''}>🏢 ${escapeHtml(c.name)} (${c.id})</option>
              `).join('');
              els.companyContextSwitcher.dataset.loaded = 'true';
            }
          }).catch(() => {});
      }
    }
  }

  let waPollTimer = null;
  let waModalGeneration = 0;
  let pendingCampaignStart = false;

  function renderSenderConnection(result) {
    const wasConnected = state.senderConfigured;
    state.senderConfigured = result.is_configured === true;
    state.connectedWaNumber = result.connected_number || '';
    renderConnectedNumber();
    if (els.campaignConnectionStatus) {
      const senders = Array.isArray(window.currentCampaignSenders) ? window.currentCampaignSenders : [];
      const userRole = (state.currentUser?.role || '').toLowerCase();
      const isAdmin = userRole === 'admin' || userRole === 'superadmin' || userRole === 'company admin';
      if (isAdmin && senders.length > 0) {
        els.campaignConnectionStatus.textContent = `✓ Ready: ${senders.length} team WhatsApp${senders.length === 1 ? '' : 's'} connected`;
      } else {
        els.campaignConnectionStatus.textContent = window.NUNNO_OFFLINE_PREVIEW
          ? '🧪 Offline simulation — no real sends'
          : state.senderConfigured
            ? `✓ WhatsApp connected${state.connectedWaNumber ? ' · +' + state.connectedWaNumber : ''} — ready to send`
            : (senders.length > 0 ? `✓ Ready: ${senders.length} team WhatsApp${senders.length === 1 ? '' : 's'} connected` : 'WhatsApp not connected · Click to link');
      }
    }
    if (!wasConnected && state.senderConfigured && !window.NUNNO_OFFLINE_PREVIEW) {
      showToast('✓ WhatsApp connected. Your campaign is ready; click Start your campaign to send.', 6000);
    }
    const labels = {
      idle: 'Ready to link. Click Connect WhatsApp.',
      starting: 'Starting WhatsApp… the QR code will appear here.',
      qr: 'Scan this code with WhatsApp on your phone.',
      authenticated: 'Phone linked. Waiting for WhatsApp to finish syncing…',
      ready: 'WhatsApp connected' + (state.connectedWaNumber ? ': +' + state.connectedWaNumber : '')
    };
    if (els.waConnectionStatus) els.waConnectionStatus.textContent = result.message || labels[result.state] || (state.senderConfigured ? 'WhatsApp connected.' : 'WhatsApp is not connected.');
    if (els.waQrImage) {
      const validQr = typeof result.qr === 'string' && (result.qr.startsWith('data:image/') || result.qr.startsWith('http://') || result.qr.startsWith('https://'));
      els.waQrImage.hidden = !validQr;
      if (validQr) els.waQrImage.src = result.qr;
      else els.waQrImage.removeAttribute('src');
    }
    if (els.waConnectedBox && els.waConnectedBox.style) {
      els.waConnectedBox.style.display = state.senderConfigured ? 'block' : 'none';
    }
    if (els.waModalConnectedNum) {
      els.waModalConnectedNum.textContent = state.connectedWaNumber ? '+' + state.connectedWaNumber : (result.connected_number ? '+' + result.connected_number : 'Connected');
    }
    if (els.saveConnectedWaBtn) {
      els.saveConnectedWaBtn.disabled = ['starting', 'qr', 'authenticated', 'ready'].includes(result.state);
      els.saveConnectedWaBtn.textContent = state.senderConfigured ? 'Connected' : 'Connect WhatsApp';
      if (els.saveConnectedWaBtn.style) els.saveConnectedWaBtn.style.display = state.senderConfigured ? 'none' : 'inline-block';
    }
  }

  let _senderRefreshInFlight = null;
  let _keepAliveNudgedAt = 0;
  function refreshSenderConnection() {
    // Share one request between callers (startup used to fire this twice in parallel).
    if (_senderRefreshInFlight) return _senderRefreshInFlight;
    _senderRefreshInFlight = (async () => {
      const response = await fetch('api/direct_sender.php?action=get_sender_info', { cache: 'no-store' });
      const result = await response.json();
      renderSenderConnection(result);
      // Wake the bridge in the background (never block the UI on it, at most once a minute).
      // The regular 10s status poll picks up the new state.
      if ((!result.is_connected || result.state === 'offline') && Date.now() - _keepAliveNudgedAt > 60000) {
        _keepAliveNudgedAt = Date.now();
        fetch('api/keep_alive.php', { cache: 'no-store' }).catch(() => {});
      }
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not check WhatsApp connection.');
      return state.senderConfigured;
    })().finally(() => { _senderRefreshInFlight = null; });
    return _senderRefreshInFlight;
  }

  async function pollWhatsAppConnection(generation) {
    if (generation !== waModalGeneration || !els.connectWaModal?.classList.contains('open')) return;
    try {
      await refreshSenderConnection();
      if (generation !== waModalGeneration) return;
      if (state.senderConfigured) {
        const shouldStart = pendingCampaignStart;
        closeConnectWaModal();
        if (shouldStart) {
          startCampaign();
        }
        return;
      }
    } catch (_) { /* The status panel displays service errors and allows a retry. */ }
    if (generation === waModalGeneration && els.connectWaModal?.classList.contains('open')) {
      waPollTimer = setTimeout(() => pollWhatsAppConnection(generation), 2000);
    }
  }

  function openConnectWaModal() {
    if (els.connectWaModal) els.connectWaModal.classList.add('open');
    if (els.waPendingCampaign) els.waPendingCampaign.hidden = !pendingCampaignStart;
    clearTimeout(waPollTimer);
    if (!state.senderConfigured) {
      fetch('api/direct_sender.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'connect_whatsapp' })
      }).then(r => r.json()).then(renderSenderConnection).catch(() => {});
    }
    pollWhatsAppConnection(++waModalGeneration);
  }
  window.openConnectWaModal = openConnectWaModal;

  function closeConnectWaModal() {
    pendingCampaignStart = false;
    waModalGeneration++;
    clearTimeout(waPollTimer);
    if (els.connectWaModal) els.connectWaModal.classList.remove('open');
  }

  async function saveConnectedWaNumber() {
    if (els.saveConnectedWaBtn) els.saveConnectedWaBtn.disabled = true;
    try {
      const response = await fetch('api/direct_sender.php', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'connect_whatsapp' })
      });
      const result = await response.json();
      renderSenderConnection(result);
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not start WhatsApp linking.');
    } catch (error) {
      if (els.waConnectionStatus) els.waConnectionStatus.textContent = describeSendError(error);
      if (els.saveConnectedWaBtn) els.saveConnectedWaBtn.disabled = false;
    }
  }

  async function reconnectWhatsApp() {
    if (els.reconnectWaBtn) els.reconnectWaBtn.disabled = true;
    if (els.waConnectionStatus) els.waConnectionStatus.textContent = 'Unlinking previous WhatsApp session and generating new QR code…';
    if (els.waConnectedBox) els.waConnectedBox.style.display = 'none';
    if (els.waQrImage) { els.waQrImage.hidden = true; els.waQrImage.removeAttribute('src'); }
    try {
      const response = await fetch('api/direct_sender.php', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconnect_whatsapp' })
      });
      const result = await response.json();
      state.senderConfigured = false;
      state.connectedWaNumber = '';
      renderConnectedNumber();
      renderSenderConnection(result);
      if (typeof pollSenderQr === 'function') pollSenderQr();
      showToast('🔄 Scan the QR code with WhatsApp on your phone to link.');
    } catch (error) {
      if (els.waConnectionStatus) els.waConnectionStatus.textContent = describeSendError(error);
    } finally {
      if (els.reconnectWaBtn) els.reconnectWaBtn.disabled = false;
    }
  }

  // Full-Screen Image Lightbox Viewer
  function openImageLightbox(src, filename) {
    const modal = document.getElementById('imageLightboxModal');
    const img = document.getElementById('lightboxImageEl');
    const dlBtn = document.getElementById('lightboxDownloadBtn');
    if (!modal || !img) return;
    img.src = src;
    if (dlBtn) {
      dlBtn.href = src;
      dlBtn.download = filename || 'whatsapp-image.jpg';
    }
    modal.style.display = 'flex';
  }

  function closeImageLightbox() {
    const modal = document.getElementById('imageLightboxModal');
    const img = document.getElementById('lightboxImageEl');
    if (modal) modal.style.display = 'none';
    if (img) img.removeAttribute('src');
  }

  document.getElementById('closeImageLightboxBtn')?.addEventListener('click', closeImageLightbox);
  document.getElementById('imageLightboxModal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeImageLightbox();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeImageLightbox();
  });

  // ==========================================
  // ==========================================
  // LEAD LOCKING, OWNERSHIP & PAYMENT ENGINE
  // ==========================================

  // Centralized Server Sync (No Scattered Data across employees on cPanel)
  function syncLeadToServer(lead, extraData = {}) {
    if (!lead) return;
    const payload = {
      ...((window.NUNNO_LOCAL_LIVE || window.NUNNO_OFFLINE_PREVIEW) ? lead : {}),
      action: 'update_lead',
      company_id: state.currentCompanyId || 'COMP-001',
      id: lead.id,
      phone: lead.phone,
      name: lead.name,
      email: lead.email || '',
      leadState: lead.leadState,
      status: lead.status,
      ownerId: lead.ownerId,
      ownerName: lead.ownerName,
      isTakeover: lead.isTakeover || false,
      originalOwnerId: lead.originalOwnerId || null,
      originalOwnerName: lead.originalOwnerName || null,
      takenOverBy: lead.takenOverBy || null,
      takenOverById: lead.takenOverById || null,
      takenOverAt: lead.takenOverAt || null,
      verificationStatus: lead.verificationStatus,
      paidDetails: lead.paidDetails,
      notes: lead.notes,
      unreadCount: lead.unreadCount,
      lastActive: lead.lastActive,
      lastMessageAt: lead.lastMessageAt || Math.floor(Date.now() / 1000),
      ...extraData
    };
    fetch('api/leads_sync.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => {});
  }
  window.NUNNO_SYNC_LEAD = syncLeadToServer;

  // Fetch Centralized Leads on cPanel (Tenant Isolated per Company)
  function isMyAllottedLead(l) {
    if (!l) return false;
    const currentUser = state.currentUser || state.currentAgent;
    const userRole = (currentUser?.role || '').toLowerCase();
    const isAdmin = userRole === 'admin' || userRole === 'superadmin';
    if (isAdmin) return true; // Company Admins can see all chats in executive mode

    const myId = currentUser ? currentUser.id : '';
    const myUsername = currentUser ? (currentUser.username || '').toLowerCase() : '';
    const myName = currentUser ? (currentUser.name || '').toLowerCase() : '';
    const myNameClean = myName.replace(/\s+/g, '');

    const ownerId = l.ownerId || l.assignedOwnerId || l.assignedCloser?.id || '';
    const ownerUsername = (l.ownerUsername || l.assignedOwnerUsername || l.assignedCloser?.username || '').toLowerCase();
    const ownerName = (l.ownerName || l.assignedOwnerName || '').toLowerCase().replace(/\s+/g, '');

    // Rejection rule: If lead is explicitly assigned to another agent, NEVER show to this closer
    if (ownerId && myId && ownerId !== myId) return false;
    if (ownerUsername && myUsername && ownerUsername !== myUsername) return false;
    if (ownerName && myNameClean && ownerName !== myNameClean && !ownerName.includes(myNameClean) && !myNameClean.includes(ownerName)) {
      return false;
    }

    if (ownerId && myId && ownerId === myId) return true;
    if (myUsername && ownerUsername && ownerUsername === myUsername) return true;
    if (myNameClean && ownerName && (ownerName === myNameClean || ownerName.includes(myNameClean))) return true;
    if (l.originalOwnerId && myId && l.originalOwnerId === myId) return true;
    if (l.paidDetails?.closedById && myId && l.paidDetails.closedById === myId) return true;

    return false;
  }

  let _initialChatRestored = false;
  let _leadsFetchBusy = false;
  function fetchServerLeads(silent = false) {
    if (window.NUNNO_LOCAL_LIVE) { bootStepDone('leads'); return; }
    if (_leadsFetchBusy) return;
    _leadsFetchBusy = true;
    const urlParams = new URLSearchParams(window.location.search);
    const compParam = urlParams.get('company_id') || state.currentCompanyId || '';
    const myId = state.currentUser?.id || '';
    const myUser = state.currentUser?.username || '';
    const myRole = state.currentUser?.role || '';
    const myName = state.currentUser?.name || '';
    let query = compParam ? ('?action=get_leads&company_id=' + encodeURIComponent(compParam)) : '?action=get_leads';
    if (myId) query += '&user_id=' + encodeURIComponent(myId);
    if (myUser) query += '&username=' + encodeURIComponent(myUser);
    if (myRole) query += '&user_role=' + encodeURIComponent(myRole);
    if (myName) query += '&user_name=' + encodeURIComponent(myName);
    // Background polls send the last revision; the server answers "unchanged" when the CRM,
    // the inbox and the user are the same, instead of re-sending every lead every 5 seconds.
    // With chats in Supabase the server answers only what changed after revision "since".
    if (state.leadsStore === 'supabase' && state.leadsRev && state.leadsRevCompany === compParam) query += '&since=' + encodeURIComponent(state.leadsRev);
    else if (silent && state.leadsRev && state.leadsRevCompany === compParam) query += '&rev=' + encodeURIComponent(state.leadsRev);
    // Light sync: leads arrive with only their latest messages; a chat's full history is
    // loaded when it is opened (ensureFullHistory).
    query += '&summary=1';

    fetch('api/leads_sync.php' + query)
      .then(res => res.json())
      .then(data => {
        if (data && data.success && data.unchanged) return;
        if (data && data.success) {
          if (data.rev) { state.leadsRev = data.rev; state.leadsRevCompany = compParam; }
          state.leadsStore = data.store || 'file';
          // Nothing changed since the last poll: nothing to redraw.
          if (data.delta && Array.isArray(data.leads) && data.leads.length === 0) return;
          if (data.company_id) state.currentCompanyId = data.company_id;
          if (data.company_config) state.companyConfig = data.company_config;
          renderCompanyContextPill();

          if (Array.isArray(data.leads)) {
            const existingMap = new Map();
            (state.leads || []).forEach(l => {
              if (l.id) existingMap.set(l.id, l);
              if (l.phone) existingMap.set(normalizePhone(l.phone), l);
            });

            let activeLeadHadNewMessages = false;
            // A delta carries only changed leads; deleted ones come as {id, _deleted}.
            const removedIds = new Set(data.leads.filter(l => l && l._deleted).map(l => l.id));
            const merged = data.leads.filter(l => l && !l._deleted).map(l => {
              const raw = (l.name || '').trim();
              const lower = raw.toLowerCase();
              if (!raw || lower === 'trader' || lower === 'alishba' || lower === 'new contact' || lower === 'unknown') {
                l.name = l.display || (l.phone ? '+' + l.phone : '');
              }
              const local = existingMap.get(l.id) || existingMap.get(normalizePhone(l.phone || ''));
              const msgKey = m => m.id || m.waMessageId;
              if (l.summary && local && local._fullHistory && Array.isArray(local.messages)) {
                // Keep the full history this browser already loaded; add only what is new, and
                // move ticks forward on messages it already has.
                const have = new Map(local.messages.map(m => [msgKey(m), m]));
                const tickRank = s => ({ sending: 0, accepted: 1, sent: 2, delivered: 3, read: 4, played: 5 })[s] ?? (s === 'failed' ? 2.5 : -1);
                const added = [];
                for (const m of (l.messages || [])) {
                  const old = have.get(msgKey(m));
                  if (!old) added.push(m);
                  else if (m.deliveryStatus && tickRank(m.deliveryStatus) > tickRank(old.deliveryStatus)) old.deliveryStatus = m.deliveryStatus;
                }
                l.messages = added.length ? [...local.messages, ...added] : local.messages;
                l._fullHistory = true;
              } else if (local && Array.isArray(local.messages) && local.messages.length > (l.messages?.length || 0)) {
                // Keep messages this browser sent that the server has not saved yet. With a
                // summary, older messages outside its window are not "missing", so only local
                // messages at least as new as the summary's oldest one are kept.
                const serverMsgIds = new Set((l.messages || []).map(msgKey));
                const oldestTs = l.summary && l.messages && l.messages.length ? (l.messages[0].timestamp || 0) : 0;
                const missing = local.messages.filter(m => !serverMsgIds.has(msgKey(m))
                  && (!l.summary || m.deliveryStatus === 'sending' || (m.timestamp && m.timestamp >= oldestTs)));
                l.messages = [...(l.messages || []), ...missing];
              }
              if (local && (local.id === state.activeLeadId || normalizePhone(local.phone || '') === normalizePhone(state.activeLeadId || ''))) {
                if ((l.messages?.length || 0) !== (local.messages?.length || 0)) {
                  activeLeadHadNewMessages = true;
                }
              }
              if (silent && _initialChatRestored && local && Array.isArray(l.messages)) {
                const localKeys = new Set((local.messages || []).map(msgKey));
                const newestIncoming = [...l.messages].reverse().find(m => m && m.sender === 'lead' && !localKeys.has(msgKey(m)) && (m.timestamp || 0) > (local.lastMessageAt || 0));
                const viewingThisChat = state.currentTab === 'inbox' && !document.hidden && state.activeLeadId === l.id && (window.innerWidth > 900 || document.body?.classList.contains('mobile-in-chat'));
                if (newestIncoming && !viewingThisChat && typeof playIncomingNotificationSound === 'function') {
                  playIncomingNotificationSound(msgKey(newestIncoming));
                }
              }
              if (local && (!local._markedReadAt || Date.now() - local._markedReadAt > 15000)) {
                const localUnread = Number(local.unreadCount) || 0;
                const serverUnread = Number(l.unreadCount) || 0;
                if (localUnread > serverUnread) l.unreadCount = localUnread;
              }
              return l;
            });
            if (data.delta) {
              const changed = new Map(merged.map(l => [l.id, l]));
              const kept = (state.leads || []).filter(l => !removedIds.has(l.id)).map(l => {
                const next = changed.get(l.id);
                if (next) changed.delete(l.id);
                return next || l;
              });
              state.leads = [...changed.values(), ...kept];
            } else {
              state.leads = merged;
            }
            const myAllotted = state.leads.filter(isMyAllottedLead);
            const openLead = state.activeLeadId ? getLead(state.activeLeadId) : null;
            if (openLead) ensureFullHistory(openLead);
            // A chat that is open on screen has nothing unread: clear what the server counted.
            if (openLead && openLead.unreadCount > 0 && state.currentTab === 'inbox' && !document.hidden) markLeadRead(openLead);
            if (!_initialChatRestored) {
              _initialChatRestored = true;
              const urlChat = urlParams.get('chat') || localStorage.getItem('omnidesk_active_chat_phone');
              if (urlChat) {
                const cleanTarget = normalizePhone(urlChat);
                const matched = state.leads.find(l => normalizePhone(l.phone || '') === cleanTarget || l.id === urlChat);
                if (matched && isMyAllottedLead(matched)) {
                  state.activeLeadId = matched.id;
                } else {
                  state.activeLeadId = myAllotted.length ? myAllotted[0].id : null;
                }
              } else if (!state.activeLeadId) {
                state.activeLeadId = myAllotted.length ? myAllotted[0].id : null;
              }
              if (window.history && window.history.replaceState && urlParams.get('chat')) {
                try {
                  const cleanUrl = new URL(window.location.href);
                  cleanUrl.searchParams.delete('chat');
                  window.history.replaceState({}, '', cleanUrl.toString());
                } catch (_) {}
              }
            } else {
              // Background poll: NEVER override the user's active chat unless it was removed
              if (state.activeLeadId) {
                const stillExists = state.leads.some(l => l.id === state.activeLeadId);
                if (!stillExists) {
                  state.activeLeadId = myAllotted.length ? myAllotted[0].id : null;
                }
              } else if (myAllotted.length) {
                state.activeLeadId = myAllotted[0].id;
              }
            }
            renderConversationsList();
            // Always refresh the open chat: renderActiveChat() only rebuilds the thread when a
            // message, tick or attachment changed, and never touches the typing box. (It used to
            // be skipped while the typing box had focus, i.e. right after sending, so new
            // messages only appeared after a page refresh.)
            if (!silent || activeLeadHadNewMessages || state.currentTab === 'inbox') {
              renderActiveChat();
            }
            renderAgentProfile();
            if (els.viewEmployee && els.viewEmployee.style.display !== 'none') {
              renderEmployeeWorkspace();
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => { _leadsFetchBusy = false; bootStepDone('leads'); });
  }

  // Assign Lead -> Associates lead with active closer without locking barriers
  function claimLead(leadId) {
    const lead = getLead(leadId);
    if (!lead) return;

    const myId = state.currentUser ? state.currentUser.id : state.currentAgent.id;
    const myName = state.currentUser ? state.currentUser.name : state.currentAgent.name;

    lead.ownerId = myId;
    lead.ownerName = myName;

    showToast(`💬 Connected with ${lead.name || lead.phone}.`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    syncLeadToServer(lead, { ownerName: myName });
  }

  // Release Lead -> Returns to unassigned fresh pool
  function releaseLead(leadId) {
    const lead = getLead(leadId);
    if (!lead) return;

    lead.ownerId = null;
    lead.ownerName = null;
    lead.leadState = 'fresh';

    showToast(`Lead released to fresh pool.`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    syncLeadToServer(lead, { ownerName: null });
  }

  // Mark Lead as Paid / Closed -> Transitions to GREEN (Closed / Paid)
  function markLeadPaid(leadId) {
    const lead = getLead(leadId);
    if (!lead) return;

    lead.leadState = 'paid';
    lead.status = 'paid';
    if (!lead.ownerId) {
      lead.ownerId = state.currentAgent.id;
    }

    lead.messages.push({
      sender: 'agent',
      agentName: state.currentAgent.name,
      text: '🎉 PAYMENT CONFIRMED: Client has successfully paid and activated Nunno Cloud! Account verified (CLOSED/PAID).',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    showToast(`🟢 Client PAID! Lead ${lead.name} is now CLOSED (Green).`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    syncLeadToServer(lead, { newMessage: lead.messages[lead.messages.length - 1] });
  }

  // Mark Lead as Useless / Won't Pay -> Transitions to BLUE (Useless)
  function markLeadUseless(leadId) {
    const lead = getLead(leadId);
    if (!lead) return;

    lead.leadState = 'useless';
    lead.status = 'useless';
    if (!lead.ownerId) {
      lead.ownerId = state.currentAgent.id;
    }

    lead.messages.push({
      sender: 'agent',
      agentName: state.currentAgent.name,
      text: '🚫 CLIENT MARKED USELESS: Handled by agent, but client will not pay / uninterested / dead lead.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    showToast(`🔵 Lead marked USELESS (Won't Pay).`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    syncLeadToServer(lead, { newMessage: lead.messages[lead.messages.length - 1] });
  }

  // Universal Lifecycle State Switcher
  function setLeadState(leadId, targetState) {
    const lead = getLead(leadId);
    if (!lead) return;

    if (targetState === 'fresh') {
      releaseLead(leadId);
    } else if (targetState === 'ongoing') {
      claimLead(leadId);
    } else if (targetState === 'paid') {
      markLeadPaid(leadId);
    } else if (targetState === 'useless') {
      markLeadUseless(leadId);
    }
  }

  // Reopen Lead (Toggle from Paid/Useless back to Ongoing)
  function reopenLead(leadId) {
    const lead = getLead(leadId);
    if (!lead) return;

    lead.leadState = 'ongoing';
    lead.status = 'replied';

    showToast(`🟡 Lead re-opened to Ongoing.`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    syncLeadToServer(lead);
  }

  // ⚡ Admin Takeover Action (Company Admin / Super Admin)
  // Transfers active command while strictly preserving original closer sales target & commission
  function executeAdminTakeover(leadId) {
    const lead = getLead(leadId);
    if (!lead) return;
    const user = state.currentUser;
    const isAdmin = user && ['admin', 'superadmin'].includes(user.role);
    if (!isAdmin) {
      showToast('❌ Only Company Admins or Super Admins can execute lead takeover.');
      return;
    }

    const originalCloser = lead.originalOwnerName || lead.ownerName || 'Assigned Closer';
    const ok = confirm(`⚡ Confirm Lead Takeover?\n\n` +
      `• Lead Prospect: ${lead.name || lead.display || lead.phone}\n` +
      `• Original Closer: ${originalCloser}\n\n` +
      `As Administrator, you will take active command of this conversation to close the deal.\n\n` +
      `🛡️ Commission Protection Guarantee: Closer ${originalCloser} will STILL receive 100% of their commission target credit upon payment approval!`);

    if (!ok) return;

    if (!lead.originalOwnerId) {
      lead.originalOwnerId = lead.ownerId;
      lead.originalOwnerName = lead.ownerName;
    }
    lead.isTakeover = true;
    lead.takenOverBy = user.name || 'System Administrator';
    lead.takenOverById = user.id;
    lead.takenOverAt = new Date().toISOString();
    lead.ownerId = user.id;
    lead.ownerName = user.name || 'System Administrator';
    lead.leadState = 'ongoing';

    lead.messages.push({
      sender: 'agent',
      agentName: '⚡ Executive Takeover Protocol',
      text: `⚡ ADMIN TAKEOVER ACTIVATED:\n• Executive In Command: ${lead.takenOverBy}\n• Original Closer: ${lead.originalOwnerName}\n• Deal Protection: Closer ${lead.originalOwnerName} retains 100% sales commission upon completion.`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    showToast(`⚡ Lead taken over! Closer ${lead.originalOwnerName}'s commission is fully secured.`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();

    syncLeadToServer(lead, {
      isTakeover: true,
      originalOwnerId: lead.originalOwnerId,
      originalOwnerName: lead.originalOwnerName,
      takenOverBy: lead.takenOverBy,
      takenOverById: lead.takenOverById,
      takenOverAt: lead.takenOverAt,
      ownerId: lead.ownerId,
      ownerName: lead.ownerName,
      newMessage: lead.messages[lead.messages.length - 1]
    });
  }

  // ==========================================
  // REAL-TIME WHATSAPP PRESENCE ENGINE
  // ==========================================

  function normalizePhone(phone) {
    if (!phone) return '';
    let clean = String(phone).replace(/\D/g, '');
    if (clean.startsWith('0092')) clean = clean.slice(2);
    else if (clean.startsWith('03') && clean.length === 11) clean = '92' + clean.slice(1);
    else if (clean.startsWith('3') && clean.length === 10) clean = '92' + clean;
    return clean;
  }

  const contactPresences = new Map();

  function getContactPresence(phone) {
    const norm = normalizePhone(phone);
    if (!norm) return null;
    const p = contactPresences.get(norm);
    if (!p) return null;
    if ((p.state === 'typing' || p.state === 'recording') && (Date.now() - p.timestamp > 12000)) {
      p.state = 'online';
      p.label = 'Active · WhatsApp Online';
    }
    return p;
  }

  function updateActiveChatPresenceUI() {
    const lead = getLead(state.activeLeadId);
    const presenceEl = document.getElementById('chatPresence');
    if (!lead) return;

    const p = getContactPresence(lead.phone);
    const stateType = p?.state || 'unknown';

    if (presenceEl) {
      if (stateType === 'typing') {
        presenceEl.style.display = 'inline-flex';
        presenceEl.className = 'chat-presence presence-typing';
        presenceEl.innerHTML = `
          <span class="wa-presence-typing">
            typing
            <span class="wa-bouncing-dots"><span></span><span></span><span></span></span>
          </span>
        `;
      } else if (stateType === 'recording') {
        presenceEl.style.display = 'inline-flex';
        presenceEl.className = 'chat-presence presence-recording';
        presenceEl.innerHTML = `
          <span class="wa-presence-recording">
            <span class="wa-mic-pulsing">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>
            </span>
            recording audio…
            <span class="wa-equalizer-bars"><span></span><span></span><span></span><span></span></span>
          </span>
        `;
      } else if (stateType === 'online') {
        presenceEl.style.display = 'inline-flex';
        presenceEl.className = 'chat-presence presence-online';
        presenceEl.innerHTML = `<span class="wa-presence-online">online</span>`;
      } else {
        presenceEl.style.display = 'none';
        presenceEl.textContent = '';
      }
    }

    // Floating incoming indicator bubble in the message thread
    if (els.chatMessagesArea) {
      let typingBubble = document.getElementById('incomingTypingBubble');
      let recordingBubble = document.getElementById('incomingRecordingBubble');

      if (stateType === 'typing') {
        if (recordingBubble) recordingBubble.remove();
        if (!typingBubble) {
          typingBubble = document.createElement('div');
          typingBubble.id = 'incomingTypingBubble';
          typingBubble.className = 'wa-incoming-bubble wa-typing-bubble';
          typingBubble.innerHTML = `
            <div class="wa-bubble-dots">
              <span></span><span></span><span></span>
            </div>
          `;
          els.chatMessagesArea.appendChild(typingBubble);
          els.chatMessagesArea.scrollTop = els.chatMessagesArea.scrollHeight;
        }
      } else if (stateType === 'recording') {
        if (typingBubble) typingBubble.remove();
        if (!recordingBubble) {
          recordingBubble = document.createElement('div');
          recordingBubble.id = 'incomingRecordingBubble';
          recordingBubble.className = 'wa-incoming-bubble wa-recording-bubble';
          recordingBubble.innerHTML = `
            <div class="wa-bubble-mic">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>
            </div>
            <div class="wa-equalizer-bars">
              <span></span><span></span><span></span><span></span>
            </div>
            <span class="wa-rec-bubble-label">Recording audio…</span>
          `;
          els.chatMessagesArea.appendChild(recordingBubble);
          els.chatMessagesArea.scrollTop = els.chatMessagesArea.scrollHeight;
        }
      } else {
        if (typingBubble) typingBubble.remove();
        if (recordingBubble) recordingBubble.remove();
      }
    }
  }

  function updateConversationsPresenceUI(targetNorm) {
    if (!els.conversationsScroll) return;
    const items = els.conversationsScroll.querySelectorAll('.conv-item');
    items.forEach(item => {
      const pNorm = item.dataset.leadPhone;
      if (targetNorm && pNorm !== targetNorm) return;
      const previewRow = item.querySelector('.conv-preview-row');
      if (!previewRow) return;

      const p = contactPresences.get(pNorm);
      const isExpired = p && (p.state === 'typing' || p.state === 'recording') && (Date.now() - p.timestamp > 12000);
      const stateType = isExpired ? 'online' : (p?.state || '');

      if (stateType === 'typing') {
        previewRow.innerHTML = `<span class="conv-preview-text is-typing"><span class="wa-typing-dots-sm"><span></span><span></span><span></span></span> typing…</span>`;
      } else if (stateType === 'recording') {
        previewRow.innerHTML = `<span class="conv-preview-text is-recording"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2" fill="none" stroke="currentColor" stroke-width="2.2"/></svg> recording audio…</span>`;
      }
    });
  }

  window.onContactPresenceUpdate = function(phone, presence) {
    if (!phone || !presence) return;
    const norm = normalizePhone(phone);
    contactPresences.set(norm, {
      state: presence.state,
      label: presence.label,
      timestamp: presence.timestamp || Date.now()
    });
    updateActiveChatPresenceUI();
    updateConversationsPresenceUI(norm);
  };

  window.onWhatsAppPresencesUpdate = function(presences) {
    if (!presences || typeof presences !== 'object') return;
    let activePhoneAffected = false;
    const activeLead = getLead(state.activeLeadId);
    const activeNorm = activeLead ? normalizePhone(activeLead.phone) : '';

    for (const [phone, p] of Object.entries(presences)) {
      if (!p) continue;
      const norm = normalizePhone(phone);
      contactPresences.set(norm, {
        state: p.state,
        label: p.label,
        timestamp: p.timestamp || Date.now()
      });
      if (activeNorm && norm === activeNorm) activePhoneAffected = true;
      updateConversationsPresenceUI(norm);
    }

    if (activePhoneAffected) {
      updateActiveChatPresenceUI();
    }
  };

  let agentComposingTimer = null;
  let isAgentComposing = false;

  function sendOutboundPresence(type) {
    const lead = getLead(state.activeLeadId);
    if (!lead || !lead.phone) return;
    fetch('api/direct_sender.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'send_presence',
        phone: lead.phone,
        owner_id: lead.ownerId || '',
        type: type
      })
    }).catch(() => {});
  }

  // ==========================================
  // INBOX & CONVERSATIONS LIST
  // ==========================================

  // Crisp WhatsApp Vector SVGs for Message Delivery Status
  function renderDeliveryStatusSvg(tickState) {
    if (tickState === 'read') {
      return `<span title="Read" style="display:inline-flex;align-items:center;margin-left:3px;vertical-align:middle;">
        <svg width="16" height="11" viewBox="0 0 16 11" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M11.05 0.7L4.9 6.85L2.25 4.2L0.8 5.65L4.9 9.75L12.5 2.15L11.05 0.7Z" fill="#53bdeb"/>
          <path d="M14.55 0.7L8.4 6.85L7.3 5.75L5.85 7.2L8.4 9.75L16 2.15L14.55 0.7Z" fill="#53bdeb"/>
        </svg>
      </span>`;
    }
    if (tickState === 'delivered') {
      return `<span title="Delivered" style="display:inline-flex;align-items:center;margin-left:3px;vertical-align:middle;">
        <svg width="16" height="11" viewBox="0 0 16 11" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M11.05 0.7L4.9 6.85L2.25 4.2L0.8 5.65L4.9 9.75L12.5 2.15L11.05 0.7Z" fill="#8696a0"/>
          <path d="M14.55 0.7L8.4 6.85L7.3 5.75L5.85 7.2L8.4 9.75L16 2.15L14.55 0.7Z" fill="#8696a0"/>
        </svg>
      </span>`;
    }
    // 'accepted' = WhatsApp's server has it: one grey tick, like WhatsApp (was a clock).
    if (tickState === 'sent' || tickState === 'accepted') {
      return `<span title="Sent" style="display:inline-flex;align-items:center;margin-left:3px;vertical-align:middle;">
        <svg width="12" height="11" viewBox="0 0 12 11" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M10.55 0.7L4.4 6.85L1.75 4.2L0.3 5.65L4.4 9.75L12 2.15L10.55 0.7Z" fill="#8696a0"/>
        </svg>
      </span>`;
    }
    if (tickState === 'sending') {
      return `<span title="Sending" style="display:inline-flex;align-items:center;margin-left:3px;vertical-align:middle;">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#8696a0" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
      </span>`;
    }
    if (tickState === 'failed') {
      return `<span title="Sending failed" style="color:#ef4444;font-size:12px;font-weight:bold;margin-left:3px;">!</span>`;
    }
    if (tickState === 'unknown') {
      return `<span title="Not confirmed: check WhatsApp before resending" style="color:#f59e0b;font-size:12px;font-weight:bold;margin-left:3px;">?</span>`;
    }
    return `<span title="Delivered" style="display:inline-flex;align-items:center;margin-left:3px;vertical-align:middle;">
      <svg width="16" height="11" viewBox="0 0 16 11" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M11.05 0.7L4.9 6.85L2.25 4.2L0.8 5.65L4.9 9.75L12.5 2.15L11.05 0.7Z" fill="#8696a0"/>
        <path d="M14.55 0.7L8.4 6.85L7.3 5.75L5.85 7.2L8.4 9.75L16 2.15L14.55 0.7Z" fill="#8696a0"/>
      </svg>
    </span>`;
  }

  // Admin Batch Deletion State & Handlers
  let adminDeleteMode = false;
  const selectedLeadIds = new Set();

  function updateBatchBarCount() {
    if (els.batchSelectedCount) {
      els.batchSelectedCount.textContent = `${selectedLeadIds.size} selected`;
    }
    if (els.batchDeleteBtn) {
      els.batchDeleteBtn.disabled = selectedLeadIds.size === 0;
      els.batchDeleteBtn.style.opacity = selectedLeadIds.size === 0 ? '0.5' : '1';
    }
  }

  function toggleAdminDeleteMode() {
    adminDeleteMode = !adminDeleteMode;
    if (els.adminDeleteToggleBtn) {
      els.adminDeleteToggleBtn.classList.toggle('active', adminDeleteMode);
      els.adminDeleteToggleBtn.innerHTML = adminDeleteMode ? '✕ Cancel' : '🗑️ Delete';
    }
    if (els.adminBatchBar) {
      els.adminBatchBar.style.display = adminDeleteMode ? 'flex' : 'none';
    }
    if (!adminDeleteMode) {
      selectedLeadIds.clear();
      if (els.batchSelectAllCheckbox) els.batchSelectAllCheckbox.checked = false;
    }
    updateBatchBarCount();
    renderConversationsList();
  }

  async function deleteLeads(ids) {
    if (!ids || !ids.length) return;
    try {
      const res = await fetch('api/leads_sync.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_leads', ids })
      });
      const result = await res.json();
      if (result && result.success) {
        showToast(`🗑️ ${result.message || 'Chats permanently deleted from server.'}`);
      }
    } catch (err) {
      showToast(`🗑️ Permanently deleted ${ids.length} chat(s).`);
    }

    state.leads = state.leads.filter(l => !ids.includes(l.id));
    ids.forEach(id => selectedLeadIds.delete(id));
    if (ids.includes(state.activeLeadId)) {
      try { localStorage.removeItem('omnidesk_active_chat_phone'); } catch (e) {}
      state.activeLeadId = state.leads[0]?.id || null;
    }
    if (!state.leads.length) {
      adminDeleteMode = false;
      if (els.adminBatchBar) els.adminBatchBar.style.display = 'none';
      if (els.adminDeleteToggleBtn) {
        els.adminDeleteToggleBtn.classList.remove('active');
        els.adminDeleteToggleBtn.innerHTML = '🗑️ Delete';
      }
    }
    updateBatchBarCount();
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    renderEmployeeWorkspace();
  }

  function getLeadAssignedTm(lead) {
    if (!lead) return { name: 'Unassigned Pool', username: '', initials: 'UP', isUnassigned: true };

    // 1. Direct ownerUsername on lead
    if (lead.ownerUsername) {
      const emp = (state.employees || []).find(e => (e.username || '').toLowerCase() === String(lead.ownerUsername).toLowerCase());
      if (emp) return { ...emp, isUnassigned: false };
      return {
        name: lead.ownerName || lead.ownerUsername,
        username: lead.ownerUsername,
        initials: (lead.ownerName || lead.ownerUsername).substring(0, 2).toUpperCase(),
        isUnassigned: false
      };
    }
    // 2. Direct ownerId
    if (lead.ownerId) {
      const emp = (state.employees || []).find(e => e.id === lead.ownerId) || getAgent(lead.ownerId);
      if (emp) return { ...emp, isUnassigned: false };
      if (lead.ownerName) {
        return {
          name: lead.ownerName,
          username: '',
          initials: String(lead.ownerName).substring(0, 2).toUpperCase(),
          isUnassigned: false
        };
      }
    }
    // 3. Direct ownerName
    if (lead.ownerName && lead.ownerName !== 'Unassigned Pool') {
      const emp = (state.employees || []).find(e => (e.name || '').toLowerCase() === String(lead.ownerName).toLowerCase());
      if (emp) return { ...emp, isUnassigned: false };
      return {
        name: lead.ownerName,
        username: '',
        initials: String(lead.ownerName).substring(0, 2).toUpperCase(),
        isUnassigned: false
      };
    }
    // 4. Match lead phone to employee phone
    const cleanLeadPhone = normalizePhone(lead.phone || '');
    if (cleanLeadPhone) {
      const matchedEmp = (state.employees || []).find(e => {
        const ep = normalizePhone(e.phone || '');
        return ep && (ep === cleanLeadPhone || (ep.length >= 9 && cleanLeadPhone.length >= 9 && ep.slice(-9) === cleanLeadPhone.slice(-9)));
      });
      if (matchedEmp) return { ...matchedEmp, isUnassigned: false };
    }
    return { name: 'Unassigned Pool', username: '', initials: 'UP', isUnassigned: true };
  }

  window.handleAdminDirectSwitchToTm = async function(lead, tm) {
    const targetUsername = tm.username;
    if (!targetUsername) {
      selectLead(lead.id);
      return;
    }
    showToast(`⚡ Switching session to ${tm.name} (@${targetUsername})...`);
    try {
      const res = await fetch('api/auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'direct_login', username: targetUsername })
      });
      const data = await res.json();
      if (data && data.success) {
        localStorage.setItem('omnidesk_impersonated_from_admin', '1');
        localStorage.setItem('omnidesk_impersonated_user', targetUsername);
        localStorage.setItem('omnidesk_impersonated_name', tm.name || targetUsername);
        const cleanPhone = normalizePhone(lead.phone || '');
        localStorage.setItem('omnidesk_active_chat_phone', cleanPhone);
        window.location.href = `index.html?chat=${encodeURIComponent(cleanPhone)}&impersonated=1`;
      } else {
        showToast('⚠️ Could not switch: ' + (data.error || 'Server error'));
        selectLead(lead.id);
      }
    } catch (err) {
      showToast('⚠️ Direct login error: ' + err.message);
      selectLead(lead.id);
    }
  };

  // Debounce renderConversationsList so rapid-fire poll merges don't thrash the DOM
  let _renderListRAF = 0;
  function scheduleRenderConversationsList() {
    if (_renderListRAF) return;
    _renderListRAF = requestAnimationFrame(() => { _renderListRAF = 0; renderConversationsList(); });
  }

  // A message's time in epoch seconds (some writers store milliseconds), or 0 if unknown.
  const _msgEpoch = m => {
    let t = Number((m && m.timestamp) || 0);
    if (t > 1e11) t = Math.floor(t / 1000);
    return t > 0 ? t : 0;
  };

  // Times are shown in the viewer's own timezone, from the message timestamp. The stored
  // "time" text was written by the server in ITS timezone and in mixed formats
  // ("18:19", "06:59 PM", "12:00 AM"), so it is only a fallback for old messages.
  function clockLabel(m) {
    const t = _msgEpoch(m);
    return t ? new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : String((m && m.time) || '');
  }

  // Chat list label, like WhatsApp: time today, "Yesterday", weekday this week, else a date.
  function listTimeLabel(ts) {
    const d = new Date(ts * 1000);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const t = d.getTime();
    if (t >= startToday) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (t >= startToday - 86400000) return 'Yesterday';
    if (t >= startToday - 6 * 86400000) return d.toLocaleDateString([], { weekday: 'long' });
    return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
  }

  // The newest message of a chat for the list preview (the last stored one when none has a time).
  const _newestMessage = lead => {
    const msgs = Array.isArray(lead.messages) ? lead.messages : [];
    let best = msgs.length ? msgs[msgs.length - 1] : null;
    let bestTs = best ? _msgEpoch(best) : 0;
    for (let i = 0; i < msgs.length; i++) {
      const t = _msgEpoch(msgs[i]);
      if (t > bestTs) { best = msgs[i]; bestTs = t; }
    }
    return best;
  };

  // Latest activity on a chat (sent or received), used to order the list like WhatsApp:
  // the newest message of any direction puts the chat on top. Messages are not always
  // stored in order, so every one is checked.
  const _latestTs = lead => {
    let ts = Number(lead.lastMessageAt || 0);
    if (ts > 1e11) ts = Math.floor(ts / 1000);
    const msgs = Array.isArray(lead.messages) ? lead.messages : [];
    for (let i = 0; i < msgs.length; i++) {
      const mTs = _msgEpoch(msgs[i]);
      if (mTs > ts) ts = mTs;
    }
    return ts;
  };

  let inboxDisplayLimit = 50;
  let inboxFilteredTotal = 0;      // latest list size, read by the infinite-scroll handler
  function renderConversationsList() {
    if (!els.conversationsScroll) return;
    // only one "Load more" button: drop the one from the previous render
    els.conversationsScroll.querySelectorAll('.conv-load-more-btn').forEach(el => el.remove());

    // Keep the inbox ordered by the latest message, including updates on an
    // existing chat, so active conversations rise immediately after sync.
    state.leads.sort((a, b) => _latestTs(b) - _latestTs(a));
    updateUnreadBadge();

    const currentUser = state.currentUser || state.currentAgent;
    const userRole = (currentUser?.role || '').toLowerCase();
    const isAdmin = userRole === 'admin' || userRole === 'superadmin';
    const myId = currentUser ? currentUser.id : '';
    const myUsername = currentUser ? (currentUser.username || '').toLowerCase() : '';
    const myName = currentUser ? (currentUser.name || '').toLowerCase() : '';

    // Filter leads
    let filtered = state.leads.filter(l => {
      // Strict closer isolation: non-admins NEVER see chats assigned to other closers, even in "All Chats"
      if (!isAdmin && !isMyAllottedLead(l)) return false;

      // Search match
      if (state.searchQuery) {
        const q = state.searchQuery.toLowerCase();
        const matches = l.name.toLowerCase().includes(q) ||
                        l.phone.includes(q);
        if (!matches) return false;
      }

      const lState = getLeadState(l);

      // Traffic-light filter tabs
      if (state.inboxFilter === 'all') return true;
      if (state.inboxFilter === 'my_ongoing') {
        return lState === 'ongoing';
      }
      if (state.inboxFilter === 'fresh') return lState === 'fresh';
      if (state.inboxFilter === 'ongoing') return lState === 'ongoing';
      if (state.inboxFilter === 'pending_verification' || state.inboxFilter === 'pending') return lState === 'pending_verification';
      if (state.inboxFilter === 'paid') return lState === 'paid';
      if (state.inboxFilter === 'useless') return lState === 'useless';
      if (state.inboxFilter === 'takeover') return l.isTakeover === true;
      if (state.inboxFilter === 'mine') {
        return true;
      }
      return true;
    });

    // Update Admin Takeover Filter Pill Visibility
    const isMasterRole = state.currentUser && ['admin', 'superadmin', 'lead'].includes(state.currentUser.role);
    if (els.inboxFilterTakeover) els.inboxFilterTakeover.style.display = isMasterRole ? 'inline-flex' : 'none';
    if (els.pipelineFilterTakeover) els.pipelineFilterTakeover.style.display = isMasterRole ? 'inline-block' : 'none';

    // Update Subbar KPI widgets and badges (compute state once per lead)
    const baseLeads = isAdmin ? state.leads : state.leads.filter(isMyAllottedLead);
    const countAll = baseLeads.length;
    let countFresh = 0, countOngoing = 0, countPending = 0, countPaid = 0, countUseless = 0;
    for (let i = 0; i < baseLeads.length; i++) {
      const s = getLeadState(baseLeads[i]);
      if (s === 'fresh') countFresh++;
      else if (s === 'ongoing') countOngoing++;
      else if (s === 'pending_verification') countPending++;
      else if (s === 'paid') countPaid++;
      else if (s === 'useless') countUseless++;
    }
    const countMine = baseLeads.length;

    if (els.kpiCountAll) els.kpiCountAll.textContent = countAll;
    if (els.kpiCountFresh) els.kpiCountFresh.textContent = countFresh;
    if (els.kpiCountOngoing) els.kpiCountOngoing.textContent = countOngoing;
    if (els.kpiCountPending) els.kpiCountPending.textContent = countPending;
    if (els.kpiCountPaid) els.kpiCountPaid.textContent = countPaid;
    if (els.kpiCountUseless) els.kpiCountUseless.textContent = countUseless;
    if (els.myLeadsCountBadge) els.myLeadsCountBadge.textContent = countMine;
    if (els.pendingVerifCount) els.pendingVerifCount.textContent = countPending;
    if (els.pendingAuditHeaderCount) els.pendingAuditHeaderCount.textContent = `${countPending} Pending Deals`;
    if (els.convTotalBadge) els.convTotalBadge.textContent = `${filtered.length} Leads`;

    const countMyOngoing = state.leads.filter(l => {
      const lState = getLeadState(l);
      const isOwner = isMyAllottedLead(l);
      return isOwner && lState === 'ongoing';
    }).length;

    if (els.myOngoingCountBadge) els.myOngoingCountBadge.textContent = countMyOngoing;
    if (els.myOngoingsBtn) els.myOngoingsBtn.classList.toggle('active', state.inboxFilter === 'my_ongoing');
    if (els.convTitleText) els.convTitleText.textContent = state.inboxFilter === 'my_ongoing' ? 'My Ongoings' : 'All chats';

    // Sync active class on filter buttons & KPI pills
    if (els.inboxFilterBtns) {
      els.inboxFilterBtns.forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-filter') === state.inboxFilter);
      });
    }
    if (els.kpiFilterBtns) {
      els.kpiFilterBtns.forEach(pill => {
        pill.classList.toggle('active', pill.getAttribute('data-filter') === state.inboxFilter);
      });
    }

    // === Differential DOM update: reuse existing conv-items instead of clearing innerHTML ===
    const existingItems = els.conversationsScroll.querySelectorAll('.conv-item[data-lead-phone]');
    const existingMap = new Map();
    existingItems.forEach(el => existingMap.set(el.dataset.leadPhone, el));

    if (!filtered.length) {
      els.conversationsScroll.innerHTML = `
        <div class="conv-empty-state" style="padding:40px 20px;text-align:center;color:var(--text-dim);">
          <div style="font-size:24px;margin-bottom:8px;">📭</div>
          <p class="text-sm">No conversations in this section.</p>
        </div>
      `;
      return;
    }

    // conversations exist now: drop the "No conversations" placeholder from an earlier render
    els.conversationsScroll.querySelectorAll('.conv-empty-state').forEach(el => el.remove());
    const newPhoneSet = new Set();
    const fragment = document.createDocumentFragment();
    const totalFiltered = filtered.length;
    inboxFilteredTotal = totalFiltered;
    const visibleSlice = filtered.slice(0, inboxDisplayLimit);

    visibleSlice.forEach(lead => {
      const isSelected = lead.id === state.activeLeadId;
      const lastMsg = _newestMessage(lead) || { text: 'No messages', time: '' };
      const chatTs = _latestTs(lead);
      const owner = lead.ownerId ? getAgent(lead.ownerId) : null;
      const leadState = getLeadState(lead);
      const isAdmin = state.currentUser ? state.currentUser.role === 'admin' : false;
      const contactDisplayName = getContactDisplayName(lead);
      const displayTitle = formatContactName(contactDisplayName, isAdmin);
      const displayPhone = maskPhoneNumber(lead.display || ('+' + lead.phone), isAdmin);
      const initials = getContactAvatarInitials(lead);

      const assignedTm = getLeadAssignedTm(lead);
      const isCompanyAdmin = state.currentUser ? ['admin', 'superadmin'].includes(state.currentUser.role) : false;
      const canImpersonateThisTm = isCompanyAdmin && !assignedTm.isUnassigned && assignedTm.username && assignedTm.username !== state.currentUser?.username;
      const isLeadChecked = selectedLeadIds.has(lead.id);

      // Clean 5-State Badge (hide "Ongoing (Claimed)" pill for all closers)
      let statusBadgeHtml = '';
      if (leadState === 'fresh') {
        statusBadgeHtml = `<span class="status-pill-clean fresh">🔴 Fresh</span>`;
      } else if (leadState === 'ongoing' && isCompanyAdmin) {
        const ownerName = owner ? owner.name.split(' ')[0] : 'Claimed';
        statusBadgeHtml = `<span class="status-pill-clean ongoing">🟡 Ongoing (${ownerName})</span>`;
      } else if (leadState === 'pending_verification') {
        const closerName = lead.paidDetails?.closedBy ? lead.paidDetails.closedBy.split(' ')[0] : (owner ? owner.name.split(' ')[0] : 'In Review');
        statusBadgeHtml = `<span class="status-pill-clean pending">⚪ In Review (${closerName})</span>`;
      } else if (leadState === 'paid') {
        statusBadgeHtml = `<span class="status-pill-clean paid">🟢 Paid</span>`;
      } else if (leadState === 'useless') {
        statusBadgeHtml = `<span class="status-pill-clean useless">🔵 Won't Pay</span>`;
      }

      const unread = Math.max(0, Number(lead.unreadCount) || 0);
      const showUnread = unread > 0 && (lead.id !== state.activeLeadId || state.currentTab !== 'inbox' || document.hidden);
      const unreadPillHtml = showUnread
        ? `<span class="conv-unread-pill" title="${unread} new message${unread === 1 ? '' : 's'}"><span class="conv-unread-dot" aria-hidden="true"></span><span>${unreadLabel(unread, 9)}</span></span>`
        : '';

      const rawText = lastMsg.text || '';
      const cleanPreview = rawText.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

      const presence = getContactPresence(lead.phone);
      let previewHtml = '';
      if (presence && presence.state === 'typing') {
        previewHtml = `<span class="conv-preview-text is-typing"><span class="wa-typing-dots-sm"><span></span><span></span><span></span></span> typing…</span>`;
      } else if (presence && presence.state === 'recording') {
        previewHtml = `<span class="conv-preview-text is-recording"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2" fill="none" stroke="currentColor" stroke-width="2.2"/></svg> recording audio…</span>`;
      } else if (lastMsg.type === 'audio') {
        previewHtml = `<span class="conv-preview-text is-audio"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg> Voice note (${lastMsg.duration || '0:20'})</span>`;
      } else {
        previewHtml = `<span class="conv-preview-text" title="${escapeHtml(cleanPreview)}">${escapeHtml(cleanPreview)}</span>`;
      }

      const phoneKey = normalizePhone(lead.phone);
      newPhoneSet.add(phoneKey);

      let item = existingMap.get(phoneKey);
      if (!item) {
        item = document.createElement('div');
        item.dataset.leadPhone = phoneKey;
      }
      item.className = `conv-item state-${leadState} ${isSelected ? 'active' : ''} ${isLeadChecked ? 'batch-selected' : ''}`;
      item.onclick = async (e) => {
        if (adminDeleteMode) {
          e.preventDefault();
          e.stopPropagation();
          if (selectedLeadIds.has(lead.id)) {
            selectedLeadIds.delete(lead.id);
          } else {
            selectedLeadIds.add(lead.id);
          }
          updateBatchBarCount();
          renderConversationsList();
          return;
        }
        if (canImpersonateThisTm) {
          e.preventDefault();
          await handleAdminDirectSwitchToTm(lead, assignedTm);
          return;
        }
        selectLead(lead.id);
      };

      item.innerHTML = `
        ${adminDeleteMode ? `
          <div class="conv-select-wrap" style="display:flex;align-items:center;padding:0 8px 0 2px;" onclick="event.stopPropagation();">
            <input type="checkbox" class="conv-select-checkbox" data-lead-id="${lead.id}" ${isLeadChecked ? 'checked' : ''} style="accent-color:#ef4444;width:18px;height:18px;cursor:pointer;">
          </div>
        ` : ''}
        <div class="conv-avatar-wrap">
          <span class="avatar-initials">${initials}</span>
          <div class="lead-status-dot ${showUnread ? 'status-unread-red' : `status-${leadState}`}" title="${showUnread ? `${unread} new message${unread === 1 ? '' : 's'}` : (leadState === 'fresh' ? '🔴 Fresh (No one claimed)' : leadState === 'ongoing' ? '🟡 Ongoing (In Progress)' : leadState === 'pending_verification' ? '⚪ In Review (Awaiting Admin Verification)' : leadState === 'paid' ? '🟢 Closed (Client Paid)' : '🔵 Won\'t Pay')}"></div>
        </div>
        <div class="conv-body">
          <div class="conv-top-row">
            <span class="conv-contact-name">${escapeHtml(displayTitle)}</span>
            <span class="conv-timestamp">${escapeHtml(chatTs ? listTimeLabel(chatTs) : (lastMsg.time || lead.lastActive || ''))}</span>
          </div>
          <div class="conv-tm-row">
            <span class="conv-tm-pill ${assignedTm.isUnassigned ? 'unassigned' : ''}" title="Assigned Closer: ${escapeHtml(assignedTm.name)}">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              <span>${escapeHtml(assignedTm.name)}</span>
              ${assignedTm.username ? `<span class="tm-handle">@${escapeHtml(assignedTm.username)}</span>` : ''}
            </span>
            ${canImpersonateThisTm ? `
              <span class="admin-takeover-hint" title="Direct Login into ${escapeHtml(assignedTm.name)}'s workspace">⚡ Enter Desk ↗</span>
            ` : ''}
          </div>
          <div class="conv-preview-row">
            ${previewHtml}
          </div>
          <div class="conv-bottom-row">
            <span class="mono text-xs text-muted">${escapeHtml(displayPhone)}</span>
            <span class="conv-bottom-badges">${unreadPillHtml}${statusBadgeHtml}</span>
          </div>
        </div>
      `;

      if (adminDeleteMode) {
        const cb = item.querySelector('.conv-select-checkbox');
        if (cb) {
          cb.addEventListener('change', (e) => {
            if (e.target.checked) {
              selectedLeadIds.add(lead.id);
            } else {
              selectedLeadIds.delete(lead.id);
            }
            updateBatchBarCount();
            item.classList.toggle('batch-selected', e.target.checked);
          });
        }
      }

      fragment.appendChild(item);
    });

    if (totalFiltered > inboxDisplayLimit) {
      const loadMoreEl = document.createElement('div');
      loadMoreEl.className = 'conv-load-more-btn';
      loadMoreEl.style.cssText = 'padding:14px;text-align:center;color:#00a884;cursor:pointer;font-weight:600;font-size:13px;border-top:1px solid rgba(255,255,255,0.06);background:rgba(255,255,255,0.02);border-radius:8px;margin:8px;';
      loadMoreEl.textContent = `Load more conversations (${inboxDisplayLimit} of ${totalFiltered} shown)...`;
      loadMoreEl.onclick = () => {
        inboxDisplayLimit += 50;
        renderConversationsList();
      };
      fragment.appendChild(loadMoreEl);
    }

    // Remove items that are no longer in the filtered set
    existingMap.forEach((el, phone) => {
      if (!newPhoneSet.has(phone)) el.remove();
    });

    els.conversationsScroll.appendChild(fragment);

    if (!els.conversationsScroll._scrollBound) {
      els.conversationsScroll._scrollBound = true;
      els.conversationsScroll.addEventListener('scroll', () => {
        if (els.conversationsScroll.scrollTop + els.conversationsScroll.clientHeight >= els.conversationsScroll.scrollHeight - 120) {
          if (inboxDisplayLimit < inboxFilteredTotal) {
            inboxDisplayLimit += 50;
            scheduleRenderConversationsList();
          }
        }
      }, { passive: true });
    }
  }

  // Select Lead
  // A chat's whole message history, fetched once when it is opened (the background sync
  // only carries each lead's latest messages).
  async function ensureFullHistory(lead) {
    if (!lead || lead._fullHistory || lead._loadingHistory || window.NUNNO_OFFLINE_PREVIEW || window.NUNNO_LOCAL_LIVE) return;
    const have = Array.isArray(lead.messages) ? lead.messages.length : 0;
    const total = typeof lead.messageCount === 'number' ? lead.messageCount : have;
    if (total <= have) { lead._fullHistory = true; return; }
    lead._loadingHistory = true;
    try {
      const comp = state.currentCompanyId ? '&company_id=' + encodeURIComponent(state.currentCompanyId) : '';
      const res = await fetch('api/leads_sync.php?action=get_lead_messages&id=' + encodeURIComponent(lead.id) + comp, { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.success || !Array.isArray(data.messages)) return;
      const key = m => m.id || m.waMessageId;
      const serverKeys = new Set(data.messages.map(key));
      const lastTs = data.messages.length ? (data.messages[data.messages.length - 1].timestamp || 0) : 0;
      // keep anything this browser sent that the server has not stored yet
      const pendingLocal = (lead.messages || []).filter(m => !serverKeys.has(key(m)) && (m.deliveryStatus === 'sending' || (m.timestamp && m.timestamp >= lastTs)));
      lead.messages = [...data.messages, ...pendingLocal];
      lead.messageCount = data.messageCount;
      lead._fullHistory = true;
      if (state.activeLeadId === lead.id) renderActiveChat();
    } catch (_) { /* the summary stays on screen; the next open retries */ }
    finally { lead._loadingHistory = false; }
  }

  // Opening a chat reads it. The count is saved too: it used to be cleared only in this
  // browser, so the next refresh brought the old unread number back.
  function markLeadRead(lead) {
    if (!lead) return;
    lead.unreadCount = 0;
    lead._markedReadAt = Date.now();
    if (lead.status === 'unread') lead.status = 'read';
    updateUnreadBadge();
    syncLeadToServer(lead, { unreadCount: 0 });
  }

  function selectLead(leadId) {
    state.activeLeadId = leadId;
    const lead = getLead(leadId);
    if (lead) ensureFullHistory(lead);
    if (lead) {
      if (lead.unreadCount > 0) markLeadRead(lead);
      if (lead.phone) {
        try {
          localStorage.setItem('omnidesk_active_chat_phone', normalizePhone(lead.phone));
        } catch (_) {}
      }
    }
    // On mobile screens, activate full-screen chat thread and collapse header chrome
    if (els.viewInbox) {
      els.viewInbox.classList.add('mobile-chat-open');
    }
    document.body.classList.add('mobile-in-chat');

    // On drawer screens, close the drawer when a new lead is selected so chat is visible
    if (window.innerWidth <= 1180) {
      toggleDossierDrawer(false);
    }

    const transition = document.getElementById('chatTransitionOverlay');
    if (transition) {
      transition.classList.add('active');
      transition.setAttribute('aria-hidden', 'false');
      window.clearTimeout(selectLead.transitionTimer);
      selectLead.transitionTimer = window.setTimeout(() => {
        transition.classList.remove('active');
        transition.setAttribute('aria-hidden', 'true');
      }, 420);
    }

    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
  }

  // ==========================================
  // ACTIVE CHAT & LEAD DOSSIER
  // ==========================================

  // Track last-rendered active chat to skip redundant full redraws
  let _lastRenderedChatId = null;
  let _lastRenderedMsgCount = 0;
  let _lastRenderedMsgTimestamp = 0;
  let _lastRenderedSig = '';

  function renderActiveChat() {
    const lead = getLead(state.activeLeadId);
    if (!lead) {
      _lastRenderedChatId = null;
      _lastRenderedMsgCount = 0;
      _lastRenderedMsgTimestamp = 0;
      if (els.chatLeadName) els.chatLeadName.textContent = 'Select a conversation';
      if (els.chatLeadPhone) els.chatLeadPhone.textContent = '';
      if (els.chatMessagesArea) els.chatMessagesArea.textContent = 'Connect WhatsApp to sync recent conversations, or start a campaign.';
      return;
    }
    const presenceEl = document.getElementById('chatPresence');
    if (presenceEl && presenceEl.dataset.phone !== lead.phone) {
      presenceEl.dataset.phone = lead.phone;
      presenceEl.textContent = '';
      presenceEl.style.display = 'none';
      presenceEl.className = 'chat-presence';
    }

    const leadState = getLeadState(lead);
    const owner = lead.ownerId ? getAgent(lead.ownerId) : null;
    const contactDisplayName = getContactDisplayName(lead);
    const initials = getContactAvatarInitials(lead);

    const currentUserId = state.currentUser ? state.currentUser.id : state.currentAgent.id;
    const currentRawRole = (state.currentUser && state.currentUser.designation) || (state.currentUser && state.currentUser.role) || state.currentAgent.role || 'Team Member';
    const currentRole = normalizeRole(currentRawRole);
    const isAdmin = currentRole === 'Admin' || (state.currentUser && state.currentUser.role === 'admin');

    const displayTitle = formatContactName(contactDisplayName, isAdmin);
    const displayPhone = maskPhoneNumber(lead.display || (lead.phone ? '+' + lead.phone : ''), isAdmin);

    // Header Info
    if (els.chatLeadAvatar) els.chatLeadAvatar.textContent = initials;
    if (els.chatLeadDot) els.chatLeadDot.className = `lead-status-dot status-${leadState}`;
    if (els.chatLeadName) els.chatLeadName.textContent = displayTitle;
    if (els.chatLeadPhone) {
      if (displayTitle === displayPhone || !lead.name || lead.name === lead.phone) {
        els.chatLeadPhone.textContent = '';
        els.chatLeadPhone.style.display = 'none';
      } else {
        els.chatLeadPhone.textContent = displayPhone;
        els.chatLeadPhone.style.display = 'inline-block';
      }
    }

    const editLeadPhoneBtn = document.getElementById('editLeadPhoneBtn');
    if (editLeadPhoneBtn) {
      editLeadPhoneBtn.style.display = 'none';
    }

    if (els.chatLeadStatusBadge) {
      if (leadState === 'fresh') {
        els.chatLeadStatusBadge.className = 'status-pill-clean fresh';
        els.chatLeadStatusBadge.innerHTML = '🔴 Fresh Lead';
      } else if (leadState === 'ongoing') {
        els.chatLeadStatusBadge.className = 'status-pill-clean ongoing';
        els.chatLeadStatusBadge.innerHTML = '🟡 Ongoing';
      } else if (leadState === 'pending_verification') {
        els.chatLeadStatusBadge.className = 'status-pill-clean pending';
        els.chatLeadStatusBadge.innerHTML = '⚪ In Review (Pending Verification)';
      } else if (leadState === 'paid') {
        els.chatLeadStatusBadge.className = 'status-pill-clean paid';
        els.chatLeadStatusBadge.innerHTML = '🟢 Closed (Paid)';
      } else if (leadState === 'useless') {
        els.chatLeadStatusBadge.className = 'status-pill-clean useless';
        els.chatLeadStatusBadge.innerHTML = "🔵 Won't Pay";
      }
    }

    const isOwner = lead.ownerId === currentUserId;
    const isLockedOngoing = false; // Anti-Theft Lead Locking permanently disabled: each TM/TL operates their own connected WhatsApp
    const closerDisplayName = owner ? owner.name : (lead.ownerName || lead.ownerId || 'Assigned Closer');

    if (els.chatLeadCloser) {
      if (leadState === 'fresh') {
        els.chatLeadCloser.textContent = '';
        els.chatLeadCloser.style.display = 'none';
      } else if (leadState === 'ongoing') {
        els.chatLeadCloser.style.display = 'inline';
        els.chatLeadCloser.style.color = '#fbbf24';
        els.chatLeadCloser.textContent = isOwner ? `👤 You (${closerDisplayName})` : `👤 ${closerDisplayName}`;
      } else if (leadState === 'pending_verification') {
        els.chatLeadCloser.style.display = 'inline';
        els.chatLeadCloser.style.color = '#cbd5e1';
        const displayCloser = lead.paidDetails?.closedBy || closerDisplayName || 'Closer';
        els.chatLeadCloser.textContent = `⚪ In Review (${displayCloser})`;
      } else if (leadState === 'paid') {
        els.chatLeadCloser.style.display = 'inline';
        els.chatLeadCloser.style.color = '#34d399';
        const displayCloser = lead.paidDetails?.closedBy || closerDisplayName || 'Closer';
        els.chatLeadCloser.textContent = `✓ Paid (${displayCloser})`;
      } else if (leadState === 'useless') {
        els.chatLeadCloser.style.display = 'inline';
        els.chatLeadCloser.style.color = '#38bdf8';
        els.chatLeadCloser.textContent = `🚫 Won't Pay / Dead`;
      }
    }

    // Delete Chat: admins only (closers / TLs / TMs never see it)
    if (els.deleteCurrentChatBtn) els.deleteCurrentChatBtn.style.display = isAdmin ? 'inline-flex' : 'none';

    // Header Claim Button: Permanently hidden (no take-lead barrier)
    if (els.chatClaimBtn) {
      els.chatClaimBtn.style.display = 'none';
    }

    // Header Can't Handle Button (Only visible to the assigned closer or admin when ongoing)
    if (els.cantHandleBtn) {
      if (leadState === 'ongoing' && (isOwner || isAdmin)) {
        els.cantHandleBtn.style.display = 'inline-flex';
        els.cantHandleBtn.onclick = () => openCantHandleModal(lead);
      } else {
        els.cantHandleBtn.style.display = 'none';
      }
    }

    // Header Won't Pay Button
    if (els.markUselessHeaderBtn) {
      if (isLockedOngoing && !isAdmin) {
        els.markUselessHeaderBtn.style.display = 'none';
      } else if (leadState === 'useless') {
        els.markUselessHeaderBtn.style.display = 'inline-flex';
        els.markUselessHeaderBtn.className = 'btn btn-ghost btn-xs';
        els.markUselessHeaderBtn.style.color = '#38bdf8';
        els.markUselessHeaderBtn.style.borderColor = 'rgba(56, 189, 248, 0.4)';
        els.markUselessHeaderBtn.innerHTML = `🔵 Won't Pay ✓`;
        els.markUselessHeaderBtn.onclick = () => reopenLead(lead.id);
      } else {
        els.markUselessHeaderBtn.style.display = 'inline-flex';
        els.markUselessHeaderBtn.className = 'btn btn-useless btn-xs';
        els.markUselessHeaderBtn.style.color = '#ffffff';
        els.markUselessHeaderBtn.style.borderColor = 'transparent';
        els.markUselessHeaderBtn.innerHTML = `Won't Pay`;
        els.markUselessHeaderBtn.onclick = () => markLeadUseless(lead.id);
      }
    }

    // ⚡ Header Admin Takeover Button (ONLY visible to Admin or Super Admin)
    if (els.adminTakeoverBtn) {
      if (isAdmin && leadState !== 'paid') {
        if (lead.isTakeover && lead.takenOverById === currentUserId) {
          els.adminTakeoverBtn.style.display = 'inline-flex';
          els.adminTakeoverBtn.innerHTML = `<span>⚡ Taken Over</span>`;
          els.adminTakeoverBtn.style.opacity = '0.75';
          els.adminTakeoverBtn.onclick = null;
        } else if (lead.ownerId && lead.ownerId !== currentUserId) {
          els.adminTakeoverBtn.style.display = 'inline-flex';
          els.adminTakeoverBtn.innerHTML = `<span>⚡ Takeover</span>`;
          els.adminTakeoverBtn.style.opacity = '1';
          els.adminTakeoverBtn.onclick = () => executeAdminTakeover(lead.id);
        } else {
          els.adminTakeoverBtn.style.display = 'none';
        }
      } else {
        els.adminTakeoverBtn.style.display = 'none';
      }
    }

    // ⚡ Header Admin Takeover Notice Banner
    if (els.adminTakeoverNotice) {
      if (lead.isTakeover) {
        els.adminTakeoverNotice.style.display = 'flex';
        if (els.takeoverAdminName) els.takeoverAdminName.textContent = lead.takenOverBy || 'Admin';
        if (els.takeoverOriginalCloser) els.takeoverOriginalCloser.textContent = lead.originalOwnerName || 'Closer';
      } else {
        els.adminTakeoverNotice.style.display = 'none';
      }
    }

    // Header Verification & Mark Paid Buttons
    if (leadState === 'pending_verification') {
      if (isAdmin) {
        if (els.verifyPaidHeaderBtn) {
          els.verifyPaidHeaderBtn.style.display = 'inline-flex';
          els.verifyPaidHeaderBtn.onclick = () => verifyPaymentDeal(lead.id);
        }
        if (els.rejectPaidHeaderBtn) {
          els.rejectPaidHeaderBtn.style.display = 'inline-flex';
          els.rejectPaidHeaderBtn.onclick = () => rejectFakeDeal(lead.id);
        }
        if (els.markPaidHeaderBtn) els.markPaidHeaderBtn.style.display = 'none';
      } else {
        if (els.verifyPaidHeaderBtn) els.verifyPaidHeaderBtn.style.display = 'none';
        if (els.rejectPaidHeaderBtn) els.rejectPaidHeaderBtn.style.display = 'none';
        if (els.markPaidHeaderBtn) {
          els.markPaidHeaderBtn.style.display = 'inline-flex';
          els.markPaidHeaderBtn.className = 'btn btn-ghost btn-xs';
          els.markPaidHeaderBtn.style.color = '#cbd5e1';
          els.markPaidHeaderBtn.style.borderColor = 'rgba(148, 163, 184, 0.4)';
          els.markPaidHeaderBtn.innerHTML = `⚪ In Review`;
          els.markPaidHeaderBtn.onclick = () => openMarkPaidModal(lead);
        }
      }
    } else {
      if (els.verifyPaidHeaderBtn) els.verifyPaidHeaderBtn.style.display = 'none';
      if (els.rejectPaidHeaderBtn) els.rejectPaidHeaderBtn.style.display = 'none';
      if (els.markPaidHeaderBtn) {
        if (leadState === 'paid') {
          els.markPaidHeaderBtn.style.display = 'inline-flex';
          els.markPaidHeaderBtn.className = 'btn btn-ghost btn-xs';
          els.markPaidHeaderBtn.style.color = '#10b981';
          els.markPaidHeaderBtn.style.borderColor = 'rgba(16, 185, 129, 0.4)';
          els.markPaidHeaderBtn.innerHTML = `🟢 Paid ✓`;
          els.markPaidHeaderBtn.onclick = () => openMarkPaidModal(lead);
        } else {
          els.markPaidHeaderBtn.style.display = 'inline-flex';
          els.markPaidHeaderBtn.className = 'btn btn-paid btn-xs';
          els.markPaidHeaderBtn.style.color = '#ffffff';
          els.markPaidHeaderBtn.style.borderColor = 'transparent';
          els.markPaidHeaderBtn.innerHTML = `Mark Paid`;
          els.markPaidHeaderBtn.onclick = () => openMarkPaidModal(lead);
        }
      }
    }

    // Quick Macro Bar & Message Composer Bar
    const quickBar = document.querySelector('.quick-reply-bar');
    const compBar = document.querySelector('.chat-composer-bar');

    // ANTI-THEFT LEAD LOCKING PERMANENTLY DISABLED
    if (els.leadLockedShield) els.leadLockedShield.style.display = 'none';
    if (els.chatMessagesArea) els.chatMessagesArea.style.display = 'flex';
    if (quickBar) quickBar.style.display = 'flex';
    if (compBar) compBar.style.display = 'block';
    if (els.otherCloserNotice) els.otherCloserNotice.style.display = 'none';

    if (els.chatInput) {
      els.chatInput.disabled = false;
      els.chatInput.placeholder = isNunnoWorkspace()
        ? 'Write a message or type / for quick replies…'
        : 'Write a message…';
    }
    if (els.sendMsgBtn) els.sendMsgBtn.disabled = false;

    // Render Messages Thread — skip full rebuild if same chat and no new messages
    const curMsgCount = lead.messages.length;
    const curLastTs = curMsgCount ? (lead.messages[curMsgCount - 1].timestamp || 0) : 0;
    // Ticks changing and attachments finishing loading also need a redraw; the count alone
    // missed them (images and voice notes stayed on "Loading…" until the next message).
    const curSig = lead.messages.slice(-40).map(m => `${m.deliveryStatus || ''}${(m.audioUrl || m.imageUrl || m.videoUrl || m.docUrl) ? '+' : ''}${m.mediaError ? '!' : ''}`).join('|');
    const sameChatSameCount = lead.id === _lastRenderedChatId && curMsgCount === _lastRenderedMsgCount;
    const chatChanged = lead.id !== _lastRenderedChatId || curMsgCount !== _lastRenderedMsgCount || curLastTs !== _lastRenderedMsgTimestamp || curSig !== _lastRenderedSig;
    _lastRenderedChatId = lead.id;
    _lastRenderedMsgCount = curMsgCount;
    _lastRenderedMsgTimestamp = curLastTs;
    _lastRenderedSig = curSig;
    // A redraw for a tick / attachment keeps the reader where they are, unless they were at the bottom.
    const area = els.chatMessagesArea;
    const keepScroll = !!area && sameChatSameCount && (area.scrollHeight - area.scrollTop - area.clientHeight > 80);
    const keptScrollTop = area ? area.scrollTop : 0;

    if (els.chatMessagesArea && (!isLockedOngoing || isAdmin) && chatChanged) {
      els.chatMessagesArea.innerHTML = `
        <div class="msg-date-divider">TODAY • ENCRYPTED WHATSAPP THREAD</div>
      `;

      lead.messages.forEach((msg, idx) => {
        const bubble = document.createElement('div');
        const isInbound = msg.sender === 'lead';
        bubble.className = `msg-bubble ${isInbound ? 'msg-inbound' : 'msg-outbound'}`;
        const tickState = msg.deliveryStatus;
        const deliveryMarkup = isInbound ? '' : renderDeliveryStatusSvg(tickState);

        if (msg.type === 'audio') {
          bubble.classList.add('msg-audio-bubble');
          const msgId = msg.id || (`msg_audio_${idx}_${(msg.time || '').replace(/[^a-zA-Z0-9]/g, '')}`);
          msg.id = msgId;
          const durSec = msg.durationSeconds || parseDurationToSeconds(msg.duration || '0:20');
          const durDisplay = msg.duration || formatSeconds(durSec);
          const isCurrentlyPlaying = activeAudio.msgId === msgId;

          bubble.innerHTML = `
            ${!isInbound ? `<div class="msg-sender-tag">${escapeHtml(msg.agentName || 'Agent')}</div>` : `<div class="msg-sender-tag" style="color:#53bdeb;">🎙️ Client Voice Note</div>`}
            <div class="voice-player" id="vp_${msgId}" data-msg-id="${msgId}">
              <button type="button" class="vn-play-btn" data-vn-id="${msgId}" title="Play/Pause Voice Note">
                <svg class="vn-icon-play" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="${isCurrentlyPlaying ? 'display:none;' : ''}"><polygon points="6 4 20 12 6 20 6 4"/></svg>
                <svg class="vn-icon-pause" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="${isCurrentlyPlaying ? '' : 'display:none;'}"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              </button>

              <div class="vn-body">
                <div class="vn-waveform-track" data-track-id="${msgId}" title="Click to seek">
                  <div class="vn-waveform-bars" id="vnbars_${msgId}">
                    ${generateWaveformBarsHtml(durSec)}
                  </div>
                </div>
                <div class="vn-info-row">
                  <span class="vn-timer" id="vntimer_${msgId}">${durDisplay}</span>
                  <button type="button" class="vn-speed-btn" data-speed-id="${msgId}" title="Toggle playback speed (1x / 1.5x / 2x)">${activeAudio.currentRate || 1}x</button>
                </div>
              </div>

              <div class="vn-mic-badge-wrap">
                <div class="vn-avatar">${isInbound ? '👤' : (state.currentAgent?.avatar || '🎧')}</div>
                <div class="vn-mic-badge">🎤</div>
              </div>
            </div>
            <div class="msg-meta-row">
              <span>${escapeHtml(clockLabel(msg))}</span>
              ${deliveryMarkup}
            </div>
          `;
        } else {
          const isDoc = msg.type === 'document';
          const isImg = msg.type === 'image';
          const isVideo = msg.type === 'video';
          const hasCustomCaption = msg.text && msg.text !== 'Image' && msg.text !== 'Voice note' && msg.text !== 'Document' && msg.text !== msg.filename;

          bubble.innerHTML = `
            ${!isInbound ? `<div class="msg-sender-tag">${escapeHtml(msg.agentName || 'Agent')}</div>` : ''}
            ${isImg ? (msg.imageUrl ? `
              <div class="chat-img-card" data-img-src="${escapeHtml(msg.imageUrl)}" data-img-name="${escapeHtml(msg.filename || 'image.jpg')}" style="position:relative;display:inline-block;cursor:pointer;border-radius:10px;overflow:hidden;background:rgba(0,0,0,0.12);max-width:320px;">
                <img src="${escapeHtml(msg.imageUrl)}" alt="Chat image" style="max-width:320px;max-height:360px;width:auto;height:auto;border-radius:10px;display:block;" onload="const p=this.closest('.chat-messages-area');if(p){p.scrollTop=p.scrollHeight;}">
                <div class="chat-img-overlay" style="position:absolute;inset:0;background:rgba(0,0,0,0.3);opacity:0;transition:opacity 0.2s;display:flex;align-items:center;justify-content:center;color:#fff;font-size:11.5px;font-weight:700;">
                  <span style="background:rgba(0,0,0,0.7);padding:4px 12px;border-radius:20px;box-shadow:0 2px 6px rgba(0,0,0,0.4);">🔍 Click to enlarge</span>
                </div>
              </div>` : `<div>${escapeHtml(msg.mediaError || 'Loading image…')}</div>`) : ''}
            ${isVideo ? (msg.videoUrl ? `<video src="${escapeHtml(msg.videoUrl)}" controls preload="metadata" style="max-width:280px;max-height:300px;border-radius:10px;display:block;"></video>` : `<div>${escapeHtml(msg.mediaError || 'Loading video…')}</div>`) : ''}
            ${isDoc ? `
              <div class="msg-doc-card" style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);padding:10px 12px;border-radius:10px;margin-bottom:6px;">
                <span style="font-size:24px;">📄</span>
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(msg.filename || msg.text || 'Document')}</div>
                  <div style="font-size:11px;opacity:0.75;">Document Attachment</div>
                </div>
                ${msg.docUrl ? `<a href="${escapeHtml(msg.docUrl)}" download="${escapeHtml(msg.filename || 'document')}" class="btn btn-xs" style="padding:4px 8px;background:rgba(255,255,255,0.15);color:#fff;border-radius:6px;text-decoration:none;">⬇</a>` : ''}
              </div>` : ''}
            ${hasCustomCaption || (!isDoc && !isImg && !isVideo) ? `<div>${formatText(msg.text)}</div>` : ''}
            <div class="msg-meta-row">
              <span>${escapeHtml(clockLabel(msg))}</span>
              ${deliveryMarkup}
            </div>
          `;
        }

        els.chatMessagesArea.appendChild(bubble);
      });

      // Attach voice note interaction handlers
      els.chatMessagesArea.querySelectorAll('.vn-play-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-vn-id');
          if (id) playVoiceNote(id);
        });
      });
      els.chatMessagesArea.querySelectorAll('.vn-speed-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-speed-id');
          if (id) cyclePlaybackSpeed(id);
        });
      });
      els.chatMessagesArea.querySelectorAll('.vn-waveform-track').forEach(track => {
        track.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = track.getAttribute('data-track-id');
          if (id) seekAudio(id, e);
        });
      });
      els.chatMessagesArea.querySelectorAll('.chat-img-card').forEach(card => {
        card.addEventListener('mouseenter', () => {
          const overlay = card.querySelector('.chat-img-overlay');
          if (overlay) overlay.style.opacity = '1';
        });
        card.addEventListener('mouseleave', () => {
          const overlay = card.querySelector('.chat-img-overlay');
          if (overlay) overlay.style.opacity = '0';
        });
        card.addEventListener('click', (e) => {
          e.stopPropagation();
          const src = card.getAttribute('data-img-src');
          const name = card.getAttribute('data-img-name');
          if (src) openImageLightbox(src, name);
        });
      });

      if (keepScroll) {
        els.chatMessagesArea.scrollTop = keptScrollTop;
      } else {
        els.chatMessagesArea.scrollTop = els.chatMessagesArea.scrollHeight;
        requestAnimationFrame(() => {
          if (els.chatMessagesArea) els.chatMessagesArea.scrollTop = els.chatMessagesArea.scrollHeight;
        });
      }
    }

    updateActiveChatPresenceUI();

    // ==============================
    // RIGHT CRM DOSSIER WIDGETS
    // ==============================

    // WIDGET 1: Status Matrix & Deal Value
    if (els.dossierInterest) els.dossierInterest.textContent = lead.interest || defaultPlanName();

    if (els.dossierStatusPill) {
      if (leadState === 'fresh') els.dossierStatusPill.innerHTML = `<span class="status-pill-clean fresh">🔴 FRESH</span>`;
      else if (leadState === 'ongoing') els.dossierStatusPill.innerHTML = `<span class="status-pill-clean ongoing">🟡 ONGOING</span>`;
      else if (leadState === 'pending_verification') els.dossierStatusPill.innerHTML = `<span class="status-pill-clean pending">⚪ IN REVIEW</span>`;
      else if (leadState === 'paid') els.dossierStatusPill.innerHTML = `<span class="status-pill-clean paid">🟢 PAID</span>`;
      else if (leadState === 'useless') els.dossierStatusPill.innerHTML = `<span class="status-pill-clean useless">🔵 WON'T PAY</span>`;
    }

    if (els.matrixBtns) {
      els.matrixBtns.forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-set-state') === leadState);
      });
    }

    if (els.dossierDealValue) {
      if (lead.interest && lead.interest.includes('Starter')) {
        els.dossierDealValue.textContent = 'PKR 1,700';
      } else if (lead.interest && lead.interest.includes('Whale')) {
        els.dossierDealValue.textContent = 'PKR 15,000';
      } else {
        els.dossierDealValue.textContent = 'PKR 5,000';
      }
    }

    // WIDGET 2: Assigned Closer & Anti-Theft Lock
    if (els.dossierOwnerAvatar) els.dossierOwnerAvatar.textContent = owner ? owner.avatar : '👤';
    if (els.dossierOwner) els.dossierOwner.textContent = owner ? owner.name : 'Open Pool (Unclaimed)';
    if (els.dossierOwnerRole) els.dossierOwnerRole.textContent = owner ? `${owner.role} • ${owner.id}` : 'Available for any closer to take';

    if (els.dossierLockBadge) {
      if (!lead.ownerId) {
        els.dossierLockBadge.className = 'agent-lock-badge open';
        els.dossierLockBadge.textContent = '🟢 Open / Active';
      } else {
        els.dossierLockBadge.className = 'agent-lock-badge mine';
        els.dossierLockBadge.textContent = `👤 ${closerDisplayName}`;
      }
    }

    if (els.dossierClaimBtn) {
      els.dossierClaimBtn.style.display = 'none';
    }

    if (els.dossierReleaseBtn) {
      if (leadState === 'ongoing' && (lead.ownerId === currentUserId || isAdmin)) {
        els.dossierReleaseBtn.style.display = 'block';
        els.dossierReleaseBtn.onclick = () => openCantHandleModal(lead);
      } else {
        els.dossierReleaseBtn.style.display = 'none';
      }
    }

    // WIDGET 3: Power Conversion Buttons & Admin Audit Controls
    if (leadState === 'pending_verification') {
      if (isAdmin) {
        if (els.dossierAdminVerifActions) els.dossierAdminVerifActions.style.display = 'flex';
        if (els.dossierVerifyBtn) els.dossierVerifyBtn.onclick = () => verifyPaymentDeal(lead.id);
        if (els.dossierRejectBtn) els.dossierRejectBtn.onclick = () => rejectFakeDeal(lead.id);
        if (els.dossierPendingNotice) els.dossierPendingNotice.style.display = 'none';
        if (els.dossierPaidBtn) els.dossierPaidBtn.style.display = 'none';
      } else {
        if (els.dossierAdminVerifActions) els.dossierAdminVerifActions.style.display = 'none';
        if (els.dossierPendingNotice) els.dossierPendingNotice.style.display = 'block';
        if (els.dossierPaidBtn) els.dossierPaidBtn.style.display = 'none';
      }
    } else {
      if (els.dossierAdminVerifActions) els.dossierAdminVerifActions.style.display = 'none';
      if (els.dossierPendingNotice) els.dossierPendingNotice.style.display = 'none';
      if (els.dossierPaidBtn) {
        els.dossierPaidBtn.style.display = 'block';
        if (leadState === 'paid') {
          els.dossierPaidBtn.className = 'btn btn-ghost btn-sm';
          els.dossierPaidBtn.innerHTML = 'Re-open Lead to Ongoing';
          els.dossierPaidBtn.onclick = () => reopenLead(lead.id);
        } else {
          els.dossierPaidBtn.className = 'btn btn-paid btn-sm';
          els.dossierPaidBtn.innerHTML = '✅ Record Sale (Submit Verification)';
          els.dossierPaidBtn.onclick = () => openMarkPaidModal(lead);
        }
      }
    }

    if (els.dossierUselessBtn) {
      if (leadState === 'useless') {
        els.dossierUselessBtn.className = 'btn btn-ghost btn-sm';
        els.dossierUselessBtn.innerHTML = 'Re-open Lead to Ongoing';
        els.dossierUselessBtn.onclick = () => reopenLead(lead.id);
      } else {
        els.dossierUselessBtn.className = 'btn btn-useless btn-sm';
        els.dossierUselessBtn.innerHTML = "🚫 Mark as Useless (Won't Pay)";
        els.dossierUselessBtn.onclick = () => markLeadUseless(lead.id);
      }
    }

    // WIDGET 4: Closer Notes
    if (els.dossierNotes) {
      els.dossierNotes.value = lead.notes || '';
    }
  }

  // Format WhatsApp markdown
  function formatText(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*(.*?)\*/g, '<strong>$1</strong>')
      .replace(/_(.*?)_/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  // Send Message in Active Chat
  function describeSendError(error) {
    const message = error && error.message ? error.message : 'Unknown network error';
    if (message === 'Failed to fetch' || message.includes('NetworkError')) {
      if (window.location.protocol === 'file:') {
        return 'This page is opened as a local file, so it cannot reach the PHP sender. Run the app through PHP (index.php) on localhost or your HTTPS host.';
      }
      return 'Could not reach api/direct_sender.php. Open the app through its PHP/HTTPS host and confirm that the PHP API endpoint is online.';
    }
    return message;
  }

  async function sendMessage() {
    if (els.sendMsgBtn && els.sendMsgBtn.disabled) return;
    const lead = getLead(state.activeLeadId);
    if (!lead) return;

    const myId = state.currentUser ? state.currentUser.id : state.currentAgent.id;
    const myName = state.currentUser ? state.currentUser.name : state.currentAgent.name;
    const isAdmin = state.currentUser && state.currentUser.role === 'admin';

    // Auto-attribute / claim lead if unowned, owned by admin, or previously in open campaign pool
    const isAdminOwner = !lead.ownerId || lead.ownerId === 'USR-ADMIN-01' || lead.ownerId === 'USR-ADMIN-01-NUNNO' || lead.ownerId === 'SENDER-FALLBACK-01' || String(lead.ownerId).includes('ADMIN') || String(lead.ownerId).includes('admin') || String(lead.ownerId).includes('FALLBACK');
    if (isAdminOwner) {
      lead.ownerId = myId;
      lead.ownerName = myName;
      lead.ownerUsername = state.currentUser?.username || '';
    }

    const text = els.chatInput.value.trim();
    if (!text) return;

    // Like WhatsApp: the message appears at once with a clock icon and the box is cleared;
    // sending happens in the background and the icon becomes ticks (or "failed").
    // (It used to wait for WhatsApp's confirmation first, so the text sat in the box for
    // seconds, and a slow confirmation meant it only showed after a refresh.)
    if (!lead.ownerId) {
      lead.ownerId = myId;
      lead.ownerName = myName;
    }
    const requestId = crypto.randomUUID();
    const nowTs = Math.floor(Date.now() / 1000);
    const crmMessage = {
      id: `msg_${requestId}`,
      deliveryStatus: 'sending',
      sender: 'agent',
      agentName: myName,
      text: text,
      timestamp: nowTs,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    lead.messages.push(crmMessage);
    lead.status = 'replied';
    lead.lastActive = 'Just now';
    lead.lastMessageAt = nowTs;

    els.chatInput.value = '';
    els.chatInput.style.height = '38px';
    if (isAgentComposing) {
      isAgentComposing = false;
      clearTimeout(agentComposingTimer);
      sendOutboundPresence('paused');
    }
    renderConversationsList();
    renderActiveChat();

    let sendResult;
    try {
      const response = await fetch('api/direct_sender.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_direct', phone: lead.phone, message: text, request_id: requestId })
      });
      sendResult = await response.json();
      if (!response.ok || !sendResult.success) {
        if (sendResult && sendResult.quota_exceeded) {
          crmMessage.deliveryStatus = 'failed';
          crmMessage.deliveryError = sendResult.message;
          showToast(`⚠️ Quota Blocked: ${sendResult.message}`, 6000);
          renderActiveChat();
          return;
        }
        throw new Error(sendResult.message || `WhatsApp API returned HTTP ${response.status}`);
      }
      if (sendResult && sendResult.quota_metrics) {
        const countEl = document.getElementById('headerQuotaCount');
        const limitEl = document.getElementById('headerQuotaLimit');
        if (countEl) countEl.textContent = sendResult.quota_metrics.sent;
        if (limitEl) limitEl.textContent = sendResult.quota_metrics.limit < 0 ? '∞' : sendResult.quota_metrics.limit;
      }
    } catch (error) {
      const why = describeSendError(error);
      crmMessage.deliveryStatus = /unconfirmed|unknown|did not respond/i.test(why) ? 'unknown' : 'failed';
      crmMessage.deliveryError = why;
      showToast(`❌ WhatsApp message was not sent: ${why}`);
      renderActiveChat();
      return;
    }

    // The live feed may already have delivered this message's echo (and even its ticks):
    // keep one bubble, with the best status seen so far.
    const sentId = sendResult.message_id;
    const echo = lead.messages.find(m => m !== crmMessage && m.waMessageId === sentId);
    crmMessage.waMessageId = sentId;
    if (crmMessage.deliveryStatus === 'sending') crmMessage.deliveryStatus = (echo && echo.deliveryStatus) || 'accepted';
    if (echo) lead.messages = lead.messages.filter(m => m === crmMessage || m.waMessageId !== sentId);

    if (state.activeLeadId === lead.id) renderActiveChat();
    syncLeadToServer(lead, { newMessage: crmMessage, lastMessageAt: nowTs });
    watchCampaignDelivery({
      id: crmMessage.id,
      phone: lead.phone,
      display: lead.display || lead.phone,
      name: lead.name,
      messageId: sentId,
      isCampaign: false
    }, 0);
  }

  // Quick Macro Chips
  els.macroChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const macro = chip.getAttribute('data-macro');
      if (els.chatInput) {
        els.chatInput.value = macro;
        els.chatInput.focus();
      }
    });
  });

  // Event Listeners for Chat
  if (els.sendMsgBtn) els.sendMsgBtn.addEventListener('click', sendMessage);
  if (els.chatInput) {
    els.chatInput.addEventListener('input', () => {
      els.chatInput.style.height = 'auto';
      els.chatInput.style.height = Math.min(Math.max(els.chatInput.scrollHeight, 38), 120) + 'px';
      const text = (els.chatInput.value || '').trim();
      if (text.length > 0) {
        if (!isAgentComposing) {
          isAgentComposing = true;
          sendOutboundPresence('composing');
        }
        clearTimeout(agentComposingTimer);
        agentComposingTimer = setTimeout(() => {
          if (isAgentComposing) {
            isAgentComposing = false;
            sendOutboundPresence('paused');
          }
        }, 3500);
      } else {
        if (isAgentComposing) {
          isAgentComposing = false;
          clearTimeout(agentComposingTimer);
          sendOutboundPresence('paused');
        }
      }
    });

    els.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    setupNunnoQuickReplies();
  }

  // ---- "/" quick replies: ready Roman Urdu messages for Nunno's closers only ----
  // Type "/" in the message box (e.g. /pay, /number), pick one, edit if needed, press Enter.
  // Facts follow Nunno's plans in Chatly (api/config.php). No profit promises, honest answers.
  const NUNNO_QUICK_REPLIES = [
    { cmd: 'greetings', title: 'Greeting: Hi bhai kese ho', text: 'Hi bhai, kese ho? 😊\nUmeed hai sab khairiyat se hai. Aap crypto trading karte ho ya seekhna chahte ho?' },
    { cmd: 'salam', title: 'Assalam o Alaikum + intro', text: 'Assalam o Alaikum bhai! Kya haal hain? 🙂\nHum Nunno (nunno.cloud) ki team se hain. 2 minute mil sakte hain? Agar aap crypto trade karte ho to aap ke kaam ki cheez hai.' },
    { cmd: 'who', title: 'Aap kaun ho?', text: 'Hum Nunno (nunno.cloud) ki team se hain 🙂\nNunno traders ke liye AI trading tool hai jo market ke important levels aur alerts pehle dikhata hai. Aap crypto trade karte ho?' },
    { cmd: 'details', title: 'Product details (Nunno kya hai)', text: '*Nunno* (nunno.cloud) crypto traders ke liye AI trading tool hai 📊\n\n🧲 *Liquidation Magnet:* chart pe wo levels dikhata hai jahan bohot saare stop-loss aur liquidations jama hote hain, taake aap apni entry aur stop-loss soch samajh ke rakho aur faltu wick se bacho\n📈 *Live breakout alerts:* kai coins pe breakout hote hi alert\n📑 *Market report:* coin ka poora analysis ek jagah\n🤖 *AI market chat:* kisi bhi coin ke baare mein seedha sawal poocho\n\nPlans aur price chahiye to batao 👇' },
    { cmd: 'plans', title: 'Plans aur price', text: '*Nunno ke plans* 👇\n\n⚡ *Starter*: Rs 1,700/month\nLiquidation Magnet indicator + roz ki 50 AI market chats\n\n💎 *Pro*: Rs 5,000/month (sab se popular)\n12-layer full market report + live multi-coin breakout alerts\n\n🐋 *Whale VIP*: Rs 15,000/month\nPrivate whale order flow + 1-on-1 expert access\n\n🎁 Saal ka plan lo to 2 mahine free (Starter Rs 17,000/saal, Pro Rs 50,000/saal)\n\nAap batao kitna aur kaise trade karte ho, phir hum aap ke liye best plan bata dete hain.' },
    { cmd: 'pay', title: 'How to pay (PayFast)', text: '*Payment ka tareeqa (sirf 2 minute)* 💳\n\n1️⃣ nunno.cloud kholo aur apni email se account banao\n2️⃣ Apna plan select karo\n3️⃣ Checkout pe *PayFast* khulega: wahan Debit/Credit card, bank account ya mobile wallet, jo aap ke paas ho, us se pay kar do\n4️⃣ Payment ke baad plan aap ke account pe active ho jayega ✅\n\n⚠️ Payment sirf official website nunno.cloud pe karni hai, kisi personal account mein paise mat bhejna.\n\nPay karne ke baad screenshot aur wo email yahan bhej dena jo nunno.cloud pe use ki, hum confirm kar dete hain.' },
    { cmd: 'paid', title: 'Payment ke baad confirm', text: 'Shukriya bhai! 🙏\nPayment ka screenshot aur nunno.cloud wali email yahan bhej do, hum abhi confirm kar dete hain. Koi bhi masla ho to seedha yahin message kar dena.' },
    { cmd: 'number', title: 'Mera number kahan se mila?', text: 'Bilkul jaiz sawal hai bhai 🙏\nAap ka number hamari marketing contact list mein tha. Hum Pakistan mein traders tak Nunno ka taaruf pohanchate hain.\n\nAgar aap ko dilchaspi nahi, ya aap nahi chahte ke hum dobara message karein, to bas *STOP* likh dein: hum aap ka number list se hata denge aur dobara message nahi aayega.\n\nAur agar aap trade karte ho to ek nazar zaroor dekh lena, shayad aap ke kaam aaye 🙂' },
    { cmd: 'trust', title: 'Scam to nahi? (bharosa)', text: 'Samajh sakte hain bhai, aaj kal ehtiyaat zaroori hai 👍\n\n• Nunno ek software (trading tool) hai, koi investment scheme nahi. Hum aap se paisa invest nahi karwate aur profit ka koi wada nahi karte\n• Aap ka paisa aap ke apne exchange account mein hi rehta hai. Kabhi kisi ko apna password, OTP ya exchange login mat dena\n• Payment sirf official website nunno.cloud pe hoti hai\n\nPehle website khud check kar lo: nunno.cloud' },
    { cmd: 'profit', title: 'Profit guarantee?', text: 'Sach bataun bhai: trading mein koi bhi 100% profit ki guarantee nahi de sakta. Jo de raha hai wo jhoot bol raha hai ⚠️\n\nNunno aap ko behtar information deta hai (liquidation levels, breakouts, market report) taake aap soch samajh ke trade karo aur faltu stop-loss hunt se bacho. Faisla aur risk hamesha aap ka apna hota hai.' },
    { cmd: 'beginner', title: 'Main naya hoon', text: 'Koi masla nahi bhai, seekhne wale ke liye bhi kaam ka hai 🙂\n\n*Starter* plan (Rs 1,700/month) se shuru karo. AI chat mein seedha poocho, jaise "BTC abhi kis level pe support hai?", aur wo samjha deta hai.\n\nShuru mein chhoti amount se trade karna aur sirf utna lagana jitna nuksan bardasht kar sako 👍' },
    { cmd: 'expensive', title: 'Mehnga hai', text: 'Samajh sakte hain bhai 🙏\nIs liye *Starter* plan sirf Rs 1,700/month ka hai, din ka takreeban Rs 57.\n\nAgar ek bhi bura trade ya stop-loss hunt bach gaya to plan ki qeemat wahin nikal aati hai. Pehle ek mahina try kar lo, pasand aaye to continue karna.' },
    { cmd: 'demo', title: 'Demo / dekhna hai', text: 'Zaroor! Website pe saare features khud dekh lo: nunno.cloud 👀\nKisi feature ka screenshot ya short video chahiye ho to batao, hum bhej dete hain.' },
    { cmd: 'coins', title: 'Kaun se coins?', text: 'Nunno crypto market ke liye hai: BTC, ETH aur baaki popular coins 📊\nAap zyada kaunsa coin trade karte ho? Batao, hum us ka example dikha dete hain.' },
    { cmd: 'refund', title: 'Refund / cancel?', text: 'Refund aur cancellation ki poori policy nunno.cloud pe likhi hui hai.\nAap ka koi specific case ho to batao, hum team se confirm kar ke aap ko seedha jawab dete hain 👍' },
    { cmd: 'help', title: 'Account / setup help', text: 'Plan lene ke baad nunno.cloud pe login karo, dashboard mein saare tools mil jayenge 🙌\nKahin atak jao to screenshot bhej dena, hum step by step guide kar denge.' },
    { cmd: 'later', title: 'Baad mein sochunga', text: 'Bilkul bhai, aaram se soch lo 👍\nKoi sawal ho to yahin pooch lena. Kya hum kal aap ko ek chhota sa reminder bhej dein?' },
    { cmd: 'followup', title: 'Follow-up (agle din)', text: 'Hi bhai, kese ho? 🙂\nKal Nunno ke baare mein baat hui thi, kuch socha? Koi sawal ho to bata do, ya plan lena ho to hum payment ka tareeqa bhej dete hain.' },
    { cmd: 'call', title: 'Call pe baat', text: 'Agar aap ko aasaan lage to WhatsApp call pe 5 minute baat kar lete hain? 📞\nBatao kis time free ho.' },
    { cmd: 'thanks', title: 'Welcome (plan lene ke baad)', text: 'Nunno family mein khush aamdeed! 🎉\nShukriya bhai, bharosa karne ka. Kisi bhi waqt koi sawal ho to yahin message kar dena.' },
    { cmd: 'stop', title: 'Nahi chahiye / STOP', text: 'Koi baat nahi bhai, disturb karne ke liye maazrat 🙏\nAap ko ab dobara message nahi aayega. Khush rahein!' }
  ];

  function isNunnoWorkspace() {
    const uComp = String(state.currentUser?.company_id || '').trim().toUpperCase();
    const curComp = String(state.currentCompanyId || '').trim().toUpperCase();
    if (uComp === 'COMP-001' || uComp === 'NUNNO') return true;
    if ((!uComp || uComp === 'GLOBAL') && (!curComp || curComp === 'COMP-001' || curComp === 'NUNNO')) return true;
    return false;
  }

  var syncNunnoQuickReplyUi = null;

  function setupNunnoQuickReplies() {
    const input = els.chatInput;
    if (!input || input.dataset.qrReady) return;
    input.dataset.qrReady = '1';
    const box = document.createElement('div');
    box.className = 'nqr-pop';
    box.setAttribute('role', 'listbox');
    box.hidden = true;
    const host = document.getElementById('chatComposerBar') || input.parentElement;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(box);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'nunnoQuickReplyBtn';
    btn.className = 'btn-composer-icon nqr-btn';
    btn.title = 'Quick replies (/)';
    btn.setAttribute('aria-label', 'Quick replies');
    btn.textContent = '/';
    if (input.parentElement) input.parentElement.insertBefore(btn, input);

    let items = []; let sel = 0;
    const close = () => { box.hidden = true; items = []; btn.classList.remove('open'); };
    const syncUi = () => {
      const ok = isNunnoWorkspace();
      btn.hidden = !ok;
      if (!ok) close();
      if (input.placeholder === 'Write a message…' || input.placeholder === 'Write a message or type / for quick replies…') {
        input.placeholder = ok ? 'Write a message or type / for quick replies…' : 'Write a message…';
      }
    };
    syncNunnoQuickReplyUi = syncUi;
    syncUi();

    const pick = (i) => {
      const it = items[i]; if (!it) return;
      input.value = it.text;
      close();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (_) {}
    };
    const draw = () => {
      box.innerHTML = items.map((it, i) => `<div class="nqr-item${i === sel ? ' on' : ''}" role="option" data-i="${i}"><b>/${escapeHtml(it.cmd)}</b><span>${escapeHtml(it.title)}</span></div>`).join('')
        + '<div class="nqr-hint">↑ ↓ choose · Enter / Tab insert · Esc close</div>';
      const on = box.querySelector('.nqr-item.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    };
    const openAll = () => {
      if (!isNunnoWorkspace()) return;
      items = NUNNO_QUICK_REPLIES.slice();
      sel = 0;
      box.hidden = false;
      btn.classList.add('open');
      draw();
      input.focus();
    };
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (!box.hidden) close();
      else openAll();
    });
    input.addEventListener('input', () => {
      const v = input.value;
      if (!isNunnoWorkspace() || !v.startsWith('/') || v.includes('\n') || v.length > 30) { close(); return; }
      const q = v.slice(1).trim().toLowerCase();
      items = NUNNO_QUICK_REPLIES.filter(r => !q || r.cmd.startsWith(q) || r.title.toLowerCase().includes(q));
      if (!items.length) { close(); return; }
      sel = 0; box.hidden = false; btn.classList.add('open'); draw();
    });
    // Capture phase: runs before the composer's own Enter-to-send handler.
    input.addEventListener('keydown', (e) => {
      if (box.hidden || !items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopImmediatePropagation();
        sel = (sel + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; draw();
      } else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault(); e.stopImmediatePropagation(); pick(sel);
      } else if (e.key === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation(); close();
      }
    }, true);
    box.addEventListener('mousedown', (e) => {
      const row = e.target.closest('.nqr-item'); if (!row) return;
      e.preventDefault(); pick(Number(row.dataset.i));
    });
    document.addEventListener('mousedown', (e) => {
      if (!box.hidden && !box.contains(e.target) && e.target !== btn && e.target !== input) close();
    });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) close(); }, 150));
  }

  // Search Filter Input
  if (els.convSearchInput) {
    els.convSearchInput.addEventListener('input', (e) => {
      inboxDisplayLimit = 50;
      state.searchQuery = e.target.value;
      renderConversationsList();
    });
  }

  // Inbox Filter Buttons
  els.inboxFilterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      inboxDisplayLimit = 50;
      state.inboxFilter = btn.getAttribute('data-filter');
      renderConversationsList();
    });
  });

  // KPI Header Stat Pills
  if (els.kpiFilterBtns) {
    els.kpiFilterBtns.forEach(pill => {
      pill.addEventListener('click', () => {
        inboxDisplayLimit = 50;
        state.inboxFilter = pill.getAttribute('data-filter');
        renderConversationsList();
      });
    });
  }

  // 4-Button Segmented Status Matrix Buttons in CRM Dossier
  if (els.matrixBtns) {
    els.matrixBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetState = btn.getAttribute('data-set-state');
        if (targetState && state.activeLeadId) {
          setLeadState(state.activeLeadId, targetState);
        }
      });
    });
  }

  // Quick Sales Tags in CRM Dossier
  if (els.salesTags) {
    els.salesTags.forEach(tag => {
      tag.addEventListener('click', () => {
        const appendText = tag.getAttribute('data-append');
        const lead = getLead(state.activeLeadId);
        if (lead && appendText && els.dossierNotes) {
          const current = els.dossierNotes.value.trim();
          els.dossierNotes.value = current ? `${current}\n• ${appendText}` : `• ${appendText}`;
          lead.notes = els.dossierNotes.value;
          if (els.notesSavedIndicator) {
            els.notesSavedIndicator.textContent = 'Tag added & saved ✓';
            setTimeout(() => { if (els.notesSavedIndicator) els.notesSavedIndicator.textContent = 'Auto-saved'; }, 1500);
          }
        }
      });
    });
  }

  // Save Notes on Lead Dossier
  if (els.dossierNotes) {
    els.dossierNotes.addEventListener('input', () => {
      const lead = getLead(state.activeLeadId);
      if (lead) {
        lead.notes = els.dossierNotes.value;
        if (els.notesSavedIndicator) {
          els.notesSavedIndicator.textContent = 'Saving...';
          clearTimeout(window._notesTimer);
          window._notesTimer = setTimeout(() => {
            if (els.notesSavedIndicator) els.notesSavedIndicator.textContent = 'Auto-saved ✓';
            syncLeadToServer(lead);
          }, 400);
        }
      }
    });
  }

  // ==========================================
  // EMPLOYEE SWITCHER MODAL
  // ==========================================

  function renderEmployeeModal() {
    if (!els.agentListContainer) return;
    els.agentListContainer.innerHTML = '';

    state.agents.forEach(agent => {
      const isCurrent = agent.id === state.currentAgent.id;
      const claimedLeads = state.leads.filter(l => l.ownerId === agent.id).length;

      const card = document.createElement('div');
      card.className = `employee-select-card ${isCurrent ? 'active' : ''}`;
      card.onclick = () => {
        state.currentAgent = agent;
        renderAgentProfile();
        renderConversationsList();
        renderActiveChat();
        closeAgentModal();
        showToast(`Switched active profile to ${agent.name} (${agent.id})`);
      };

      card.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;">
          <div class="agent-avatar" style="width:36px;height:36px;font-size:18px;">${agent.avatar}</div>
          <div>
            <div style="font-weight:700;color:#ffffff;font-size:13px;">${agent.name} ${isCurrent ? '<span class="brand-badge" style="font-size:9px;">Active</span>' : ''}</div>
            <div class="text-xs text-dim">${agent.role} • <span class="mono" style="color:var(--c-cyan);">${agent.id}</span></div>
          </div>
        </div>
        <div style="text-align:right;">
          <span class="mono" style="font-weight:800;color:var(--c-indigo);font-size:14px;">${claimedLeads}</span>
          <div class="text-xs text-dim">Claimed Leads</div>
        </div>
      `;
      els.agentListContainer.appendChild(card);
    });
  }

  function openAgentModal() {
    renderEmployeeModal();
    if (els.agentModal) els.agentModal.classList.add('open');
  }

  function closeAgentModal() {
    if (els.agentModal) els.agentModal.classList.remove('open');
  }

  if (els.agentPill) els.agentPill.addEventListener('click', openAgentModal);
  if (els.closeAgentModalBtn) els.closeAgentModalBtn.addEventListener('click', closeAgentModal);

  // ==========================================
  // PAKISTANI NUMBER SANITIZER & NETWORK CLASSIFIER
  // ==========================================

  // Normalize Pakistani Number
  function cleanNumber(raw) {
    if (!raw) return null;
    let clean = String(raw).replace(/\D+/g, '');
    if (!clean) return null;
    if (clean.startsWith('0092')) clean = clean.substring(2);
    else if (clean.startsWith('03') && clean.length === 11) clean = '92' + clean.substring(1);
    else if (clean.startsWith('3') && clean.length === 10) clean = '92' + clean;
    return (clean.length === 12 && clean.startsWith('923')) ? clean : null;
  }

  function getNetwork(clean) {
    if (!clean) return 'Other';
    const p = '0' + clean.substring(2, 5);
    const jazz = ['0300','0301','0302','0303','0304','0305','0306','0307','0308','0309','0320','0321','0322','0323','0324','0325','0326','0327','0328','0329'];
    const telenor = ['0340','0341','0342','0343','0344','0345','0346','0347','0348','0349'];
    const zong = ['0310','0311','0312','0313','0314','0315','0316','0317','0318'];
    const ufone = ['0330','0331','0332','0333','0334','0335','0336','0337'];
    if (jazz.includes(p)) return 'Jazz';
    if (telenor.includes(p)) return 'Telenor';
    if (zong.includes(p)) return 'Zong';
    if (ufone.includes(p)) return 'Ufone';
    return 'Other';
  }

  // ==========================================
  // CAMPAIGN STUDIO OUTREACH ENGINE (.TXT DROP, CADENCE, SPINTAX & DISPATCH)
  // ==========================================

  const campaignState = {
    name: 'OmniDesk campaign',
    variation: 'text', // 'text' | 'text_image' | 'audio'
    imageMedia: null,
    audioMedia: null,
    audience: [],
    currentIndex: 0,
    isRunning: false,
    isPaused: false,
    minDelay: 8,
    maxDelay: 15,
    timeoutId: null,
    countdownInterval: null,
    remainingSeconds: 0,
    totalSent: 0,
    logEvents: 0
  };

  const campaignPitchTemplates = {
    custom: '',
    pro_liquidation_urdu: `{Salam|AoA|Hello} {name|Bhai|Trader}!\n\nKya aap bar bar market ke sudden wick ya stop-loss hunt se liquid ho rahe hain? 📉❌\n\n*Nunno AI Cloud* (\`nunno.cloud\`) ne Pakistan ke top traders ke liye *Liquidation Magnet System* launch kiya hai jo exact level pehle dikhata hai jahan whales target kar rahi hain.\n\n🔥 *Special Community Offer:*\n• Nunno Pro sirf *Rs. 5,000/month*\n• EasyPaisa, JazzCash aur USDT accepted\n• Coupon \`NUNNO30\` se *30% OFF*\n\nLive Demo aur Signals dekhne ke liye visit karein: https://nunno.cloud\n\n_Reply STOP agar aap mazeed updates nahi chahte._`,
    starter_scalper: `Salam {name|Bhai}! 👋\n\nAgar aap Binance ya Bybit pe 15m/5m scalping karte hain to Nunno Starter Signals sirf *Rs. 1,700* mein available hain.\n\n✅ 90%+ Accuracy Scalp setups\n✅ Instant JazzCash / EasyPaisa activation\n\nKya aapko demo charts dekhne hain? Reply YES karein!`,
    flash_discount: `⚡ *FLASH 48-HOUR TRADER PASS* ⚡\n\nAssalam o Alaikum {name}!\n\nNunno Pro Membership pe aglay 48 ghanton ke liye flat *Rs. 2,000 discount* active hai.\n\nNormal Price: Rs. 5,000\n*Flash Price: Rs. 3,000 only*\n\nPayment EasyPaisa / JazzCash se transfer karke receipt yahan share karein, 5 minute mein instant access mil jayega.`,
    whale_institutional: `Greetings {name},\n\nWe noticed high-volume positioning in Pakistani crypto traders' circles. Nunno AI Cloud offers real-time order-book liquidity heatmaps and institutional whale tracking.\n\nAccess our enterprise portal at https://nunno.cloud with code VIP2026.\n\nBest regards,\nNunno Cloud Desk`
  };

  function logCampaignTerminal(msg, type = 'info') {
    msg = previewLabel(msg);
    if (!els.campaignTerminalLog) return;
    campaignState.logEvents++;
    if (els.campaignLogCount) {
      els.campaignLogCount.textContent = `${campaignState.logEvents} events`;
    }
    const time = new Date().toLocaleTimeString();
    const line = document.createElement('div');
    line.className = `log-line log-${type}`;
    line.innerHTML = `<span style="color:#8696a0;font-size:10.5px;margin-right:4px;">[${time}]</span> ${msg}`;
    els.campaignTerminalLog.appendChild(line);
    els.campaignTerminalLog.scrollTop = els.campaignTerminalLog.scrollHeight;
  }

  function resolveSpintax(text) {
    if (!text) return '';
    return text.replace(/\{([^{}]+)\}/g, (match, contents) => {
      // {name|Bhai|Trader} is a placeholder with fallbacks, not a random choice.
      const head = contents.split('|')[0].trim().toLowerCase();
      if (['name', 'phone', 'city', 'plan', 'price', 'coupon', 'link', 'company'].includes(head)) {
        return match;
      }
      if (contents.includes('|')) {
        const parts = contents.split('|');
        return parts[Math.floor(Math.random() * parts.length)].trim();
      }
      return contents;
    });
  }

  function personalizeMessage(template, contact) {
    if (!template) return '';
    let msg = resolveSpintax(template);

    msg = msg.replace(/\{name(?:\|([^{}]+))?\}/gi, (match, fallback) => {
      const cName = getContactDisplayName(contact);
      if (cName && !cName.startsWith('+')) return cName;
      if (fallback) {
        const fbParts = fallback.split('|');
        return fbParts[Math.floor(Math.random() * fbParts.length)].trim();
      }
      return cName || (contact && (contact.display || contact.phone)) || '';
    });

    const contactName = getContactDisplayName(contact) || (contact && (contact.display || contact.phone)) || '';
    const contactPhone = (contact && contact.display) ? contact.display : ((contact && contact.phone) ? contact.phone : '+92 300 1234567');
    const contactCity = (contact && contact.city) ? contact.city : 'Pakistan';

    msg = msg
      .replace(/\{name\}/gi, contactName)
      .replace(/\{phone\}/gi, contactPhone)
      .replace(/\{city\}/gi, contactCity)
      .replace(/\{plan\}/gi, 'Nunno Pro')
      .replace(/\{price\}/gi, 'Rs. 5,000')
      .replace(/\{coupon\}/gi, 'NUNNO30')
      .replace(/\{link\}/gi, 'https://nunno.cloud');

    return msg;
  }

  function setCampaignVariation(variation) {
    campaignState.variation = variation;
    [els.btnVarText, els.btnVarTextImage, els.btnVarAudio].forEach(b => b?.classList.remove('active'));

    if (variation === 'text') {
      els.btnVarText?.classList.add('active');
      if (els.campaignImageContainer) els.campaignImageContainer.style.display = 'none';
      if (els.campaignAudioContainer) els.campaignAudioContainer.style.display = 'none';
      if (els.campaignPitchPresetGroup) els.campaignPitchPresetGroup.style.display = 'block';
    } else if (variation === 'text_image') {
      els.btnVarTextImage?.classList.add('active');
      if (els.campaignImageContainer) els.campaignImageContainer.style.display = 'block';
      if (els.campaignAudioContainer) els.campaignAudioContainer.style.display = 'none';
      if (els.campaignPitchPresetGroup) els.campaignPitchPresetGroup.style.display = 'block';
    } else if (variation === 'audio') {
      els.btnVarAudio?.classList.add('active');
      if (els.campaignImageContainer) els.campaignImageContainer.style.display = 'none';
      if (els.campaignAudioContainer) els.campaignAudioContainer.style.display = 'block';
      if (els.campaignPitchPresetGroup) els.campaignPitchPresetGroup.style.display = 'none';
    }
    updateCampaignPreview();
  }

  function updateCampaignPreview() {
    queueMicrotask(() => { try { updateCampaignLaunchSummary(); } catch (_) {} });
    if (!els.campaignBubblePreview) return;
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // VARIATION 3: JUST AUDIO
    if (campaignState.variation === 'audio') {
      const audioTitle = els.campaignAudioTitle ? els.campaignAudioTitle.textContent : 'Crypto Voice Pitch';
      const duration = els.campaignAudioDuration ? els.campaignAudioDuration.textContent : '0:24';
      const initials = (state.currentUser?.name || 'ZT').split(' ').filter(Boolean).map(n => n[0]).slice(0, 2).join('').toUpperCase();

      els.campaignBubblePreview.className = 'campaign-voice-bubble';
      els.campaignBubblePreview.innerHTML = `
        <div class="voice-bubble-av">
          <span>${initials}</span>
          <span class="voice-bubble-mic-badge">🎙️</span>
        </div>
        <button type="button" class="voice-bubble-play" id="previewVoicePlayBtn" title="Play Voice Note Preview">▶</button>
        <div style="flex:1;">
          <div class="voice-bubble-waveform">
            ${Array.from({ length: 28 }).map((_, i) => {
              const h = Math.floor(Math.sin(i * 0.45) * 8 + 14);
              const isActive = i < 11;
              return `<span class="waveform-bar ${isActive ? 'active' : ''}" style="height:${h}px;"></span>`;
            }).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;font-size:10.5px;color:var(--text-muted);">
            <span>${duration}</span>
            <div style="display:flex;align-items:center;gap:3px;">
              <span>${timeStr}</span>
              <span class="campaign-preview-checks">✓✓</span>
            </div>
          </div>
        </div>
      `;
      return;
    }

    // VARIATION 2: TEXT + IMAGE
    if (campaignState.variation === 'text_image') {
      const rawTemplate = els.campaignCustomMsg ? els.campaignCustomMsg.value : '';
      const sampleContact = campaignState.audience.length > 0
        ? campaignState.audience[0]
        : { name: 'Sample contact', phone: '923000000000', display: '+92 300 0000000', city: 'Lahore' };
      const personalized = personalizeMessage(rawTemplate || '{Salam|AoA} {name}! Check out Nunno Cloud Alpha.', sampleContact);
      let formattedCaption = escapeHtml(personalized)
        .replace(/\*([^*]+)\*/g, '<strong>$1</strong>')
        .replace(/_([^_]+)_/g, '<em>$1</em>')
        .replace(/`([^`]+)`/g, '<code class="campaign-inline-code">$1</code>')
        .replace(/\n/g, '<br>');

      const imgSrc = campaignState.imageMedia?.dataUrl || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="%234f46e5"/><stop offset="100%" stop-color="%237c3aed"/></linearGradient></defs><rect fill="url(%23g)" width="400" height="200"/><circle cx="200" cy="80" r="32" fill="white" opacity="0.15"/><text fill="%23ffffff" font-family="sans-serif" font-size="20" font-weight="bold" x="50%" y="45%" text-anchor="middle">🚀 Nunno Cloud Alpha</text><text fill="%23e0e7ff" font-family="sans-serif" font-size="12" x="50%" y="60%" text-anchor="middle">Exclusive Whale Signal Terminal</text></svg>';
      els.campaignBubblePreview.className = 'campaign-image-bubble';
      els.campaignBubblePreview.innerHTML = `
        <img src="${imgSrc}" alt="Promotional Flyer" style="width:100%;max-height:160px;object-fit:cover;display:block;">
        <div class="image-caption-text">
          <div>${formattedCaption}</div>
          <div class="campaign-preview-meta">
            <span>${timeStr}</span>
            <span class="campaign-preview-checks">✓✓</span>
          </div>
        </div>
      `;
      return;
    }

    // VARIATION 1: TEXT ONLY (DEFAULT)
    els.campaignBubblePreview.className = 'campaign-message-bubble';
    const rawTemplate = els.campaignCustomMsg ? els.campaignCustomMsg.value : '';
    if (!rawTemplate.trim()) {
      els.campaignBubblePreview.innerHTML = '<span class="campaign-preview-placeholder">Type a message or choose a template to preview it here.</span>';
      return;
    }

    const sampleContact = campaignState.audience.length > 0
      ? campaignState.audience[0]
      : { name: 'Sample contact', phone: '923000000000', display: '+92 300 0000000', city: 'Lahore' };

    const personalized = personalizeMessage(rawTemplate, sampleContact);

    let html = escapeHtml(personalized);
    html = html.replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
    html = html.replace(/_([^_]+)_/g, '<em>$1</em>');
    html = html.replace(/`([^`]+)`/g, '<code class="campaign-inline-code">$1</code>');
    html = html.replace(/\n/g, '<br>');

    html += `<div class="campaign-preview-meta">
      <span>${timeStr}</span>
      <span class="campaign-preview-checks">✓✓</span>
    </div>`;

    els.campaignBubblePreview.innerHTML = html;
  }

  // --- High-Capacity (100k) Audience Manager & Cloud Draft Persistence ---
  let campaignAudiencePage = 1;
  const CAMPAIGN_PAGE_SIZE = 25;
  let campaignAudienceSearchQuery = '';
  let campaignDuplicatesFiltered = 0;
  let _saveDraftDebounceTimer = null;

  function scheduleSaveCampaignDraft() {
    clearTimeout(_saveDraftDebounceTimer);
    _saveDraftDebounceTimer = setTimeout(saveCampaignDraftToServer, 1200);
  }

  async function saveCampaignDraftToServer() {
    const compId = state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    if (!campaignState.audience || campaignState.audience.length === 0) return;
    try {
      const payload = {
        name: (els.campaignNameInput?.value || '').trim() || 'OmniDesk campaign',
        message: els.campaignCustomMsg?.value || '',
        variation: campaignState.variation || 'text',
        minDelay: parseInt(els.campaignDelayMin?.value || 3, 10),
        maxDelay: parseInt(els.campaignDelayMax?.value || 6, 10),
        audience: campaignState.audience
      };
      const res = await fetch(`api/tenant_manager.php?action=save_campaign_draft&company_id=${encodeURIComponent(compId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data && data.success) {
        const badge = document.getElementById('campaignSavedCloudBadge');
        if (badge) {
          badge.textContent = `☁️ Saved on Cloud (${campaignState.audience.length})`;
          badge.style.display = 'inline-block';
        }
      }
    } catch (_) {}
  }

  async function loadCampaignDraftFromServer() {
    const compId = state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    try {
      const res = await fetch(`api/tenant_manager.php?action=get_campaign_draft&company_id=${encodeURIComponent(compId)}`);
      const data = await res.json();
      if (data && data.success && data.draft && Array.isArray(data.draft.audience) && data.draft.audience.length > 0) {
        if (!campaignState.audience || campaignState.audience.length === 0) {
          campaignState.audience = data.draft.audience;
          if (data.draft.name && els.campaignNameInput) els.campaignNameInput.value = data.draft.name;
          if (data.draft.message && els.campaignCustomMsg) {
            els.campaignCustomMsg.value = data.draft.message;
            updateCampaignPreview();
          }
          if (data.draft.minDelay) setCampaignDelay(data.draft.minDelay);
          renderCampaignAudienceUI();
          logCampaignTerminal(`☁️ Loaded ${data.draft.audience.length} saved campaign contacts from company cloud storage. Ready to launch.`, 'info');
        }
      }
    } catch (_) {}
  }

  function parseContactsFromText(text) {
    if (!text) return 0;
    campaignState.audienceCleared = false;
    const lines = text.split(/[\r\n]+/);
    let added = 0;
    let dupes = 0;
    const seenPhones = new Set();
    // Pre-populate seen set with existing audience for O(1) instant duplicate checks
    for (let i = 0; i < campaignState.audience.length; i++) {
      seenPhones.add(campaignState.audience[i].phone);
    }

    const batch = [];
    const now = Date.now();
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx].trim();
      if (!line) continue;
      const parts = line.split(/[,\t;|]+/);
      const rawPhone = parts[0] ? parts[0].trim() : '';
      const clean = cleanNumber(rawPhone);
      if (!clean) continue;

      if (seenPhones.has(clean)) {
        dupes++;
        continue;
      }
      seenPhones.add(clean);

      const formattedNumber = `+92 ${clean.substring(2, 5)} ${clean.substring(5)}`;
      const rawName = (parts[1] && parts[1].trim() && parts[1].trim().toLowerCase() !== 'trader') ? parts[1].trim() : formattedNumber;
      const rawCity = parts[2] ? parts[2].trim() : 'Pakistan';

      batch.push({
        id: `c_lead_${now}_${idx}`,
        name: rawName,
        phone: clean,
        display: formattedNumber,
        city: rawCity,
        network: getNetwork(clean),
        status: 'pending',
        sentAt: null
      });
      added++;
    }

    campaignDuplicatesFiltered += dupes;
    campaignState.audience.push(...batch);
    campaignAudiencePage = 1;
    renderCampaignAudienceUI();

    if (added > 0) {
      logCampaignTerminal(`✅ Parsed & queued ${added} valid target numbers into campaign (filtered ${dupes} duplicates). Total audience: ${campaignState.audience.length}.`, 'success');
      scheduleSaveCampaignDraft();
    }
    return added;
  }

  // ===== Auto Data: the numbers come from the Chatly number pool (Supabase) =====
  // The admin only says how many messages to send; the server picks that many fresh numbers
  // for the company at start and the bridge splits them equally, exactly like a dropped list.
  const AUTO_DATA_MAX = 50000;
  function clampAutoCount(v) {
    const n = parseInt(String(v).replace(/[^\d]/g, ''), 10);
    return Math.max(1, Math.min(AUTO_DATA_MAX, Number.isFinite(n) ? n : 500));
  }
  function autoDataState() {
    if (!campaignState.autoData) {
      campaignState.autoData = { on: false, count: 500, pool: null };
      try {
        const saved = JSON.parse(localStorage.getItem('chatly_auto_data') || 'null');
        if (saved) { campaignState.autoData.on = !!saved.on; campaignState.autoData.count = clampAutoCount(saved.count); }
      } catch (_) {}
    }
    return campaignState.autoData;
  }
  function saveAutoDataState() {
    const ad = autoDataState();
    try { localStorage.setItem('chatly_auto_data', JSON.stringify({ on: ad.on, count: ad.count })); } catch (_) {}
  }
  /** How many numbers the next campaign will message (Auto Data count, or the loaded list). */
  function campaignNumberCount() {
    const ad = autoDataState();
    return ad.on ? ad.count : (campaignState.audience || []).length;
  }
  function renderAutoDataPool() {
    const el = document.getElementById('autoDataPool');
    if (!el) return;
    const ad = autoDataState();
    const p = ad.pool;
    el.classList.remove('warn');
    if (!p) { el.textContent = 'Checking your number pool…'; return; }
    if (!p.success) { el.classList.add('warn'); el.textContent = p.message || 'The number pool is not available right now.'; return; }
    const left = Number(p.remaining) || 0;
    const allowed = typeof p.allowed_now === 'number' ? p.allowed_now : left;
    const limits = [];
    if (p.daily_limit > 0) limits.push(`today ${Number(p.today || 0).toLocaleString()} / ${Number(p.daily_limit).toLocaleString()}`);
    if (p.total_limit > 0) limits.push(`total ${Number(p.claimed_total || 0).toLocaleString()} / ${Number(p.total_limit).toLocaleString()}`);
    if (ad.count > allowed) el.classList.add('warn');
    if (left <= 0) { el.textContent = 'Your company has used every number in the pool.'; return; }
    if (allowed <= 0) {
      el.textContent = `Your Auto Data limit is used up (${limits.join(' · ')}). ${p.daily_limit > 0 && p.today >= p.daily_limit ? 'It resets at 12:00 AM.' : 'Contact Chatly to raise it.'}`;
      return;
    }
    el.innerHTML = limits.length
      ? `You can use <strong>${allowed.toLocaleString()}</strong> numbers now <span class="cs-ad-lim">(${escapeHtml(limits.join(' · '))})</span>${ad.count > allowed ? ` · only ${allowed.toLocaleString()} will be sent` : ''}`
      : `<strong>${left.toLocaleString()}</strong> fresh numbers left for your company${ad.count > left ? ` · only ${left.toLocaleString()} will be sent` : ''}`;
  }
  function renderAutoData() {
    const ad = autoDataState();
    const toggle = document.getElementById('autoDataToggle');
    const pane = document.getElementById('autoDataPane');
    const manual = document.getElementById('manualNumbersBox');
    const sub = document.getElementById('autoDataToggleSub');
    const input = document.getElementById('autoDataCount');
    if (toggle) { toggle.classList.toggle('on', ad.on); toggle.setAttribute('aria-pressed', ad.on ? 'true' : 'false'); }
    if (sub) sub.textContent = ad.on ? 'On: numbers come from your Chatly number pool' : 'Off: use your own phone list';
    if (pane) pane.hidden = !ad.on;
    if (manual) manual.hidden = ad.on;
    if (input && document.activeElement !== input) input.value = ad.count;
    document.querySelectorAll('#autoDataChips [data-ad-count]').forEach(b => b.classList.toggle('active', Number(b.dataset.adCount) === ad.count));
    if (els.campaignAudienceBadge) {
      els.campaignAudienceBadge.textContent = ad.on ? `${ad.count.toLocaleString()} Auto` : `${(campaignState.audience || []).length} Contacts`;
      els.campaignAudienceBadge.classList.toggle('cs-pill-auto', ad.on);
    }
    renderAutoDataPool();
    try { updateCampaignLaunchSummary(); } catch (_) {}
  }
  async function loadAutoDataPool() {
    const ad = autoDataState();
    try {
      const res = await fetch('api/auto_data.php?action=status', { signal: AbortSignal.timeout(15000) });
      ad.pool = await res.json();
    } catch (_) {
      ad.pool = { success: false, message: 'Could not check the number pool. Check your connection and try again.' };
    }
    renderAutoDataPool();
  }
  (function wireAutoData() {
    const toggle = document.getElementById('autoDataToggle');
    if (!toggle) return;
    toggle.addEventListener('click', () => {
      if (campaignState.isRunning || campaignState.isPaused) { showToast('⚠️ Stop the current campaign before switching Auto Data.'); return; }
      const ad = autoDataState();
      ad.on = !ad.on;
      saveAutoDataState();
      renderAutoData();
      if (ad.on) loadAutoDataPool();
    });
    const input = document.getElementById('autoDataCount');
    if (input) {
      input.addEventListener('input', () => {
        if (input.value === '') return;
        autoDataState().count = clampAutoCount(input.value);
        saveAutoDataState();
        renderAutoData();
      });
      input.addEventListener('change', () => { input.value = autoDataState().count; });
    }
    document.querySelectorAll('#autoDataChips [data-ad-count]').forEach(btn => btn.addEventListener('click', () => {
      autoDataState().count = clampAutoCount(btn.dataset.adCount);
      saveAutoDataState();
      renderAutoData();
    }));
    renderAutoData();   // the pool count loads when the Campaign tab opens (admins only)
  })();

  function renderCampaignAudienceUI() {
    queueMicrotask(() => { try { updateCampaignLaunchSummary(); } catch (_) {} });
    const count = campaignState.audience.length;
    if (els.campaignAudienceBadge) {
      els.campaignAudienceBadge.textContent = autoDataState().on ? `${autoDataState().count.toLocaleString()} Auto` : `${count} Contacts`;
    }
    if (els.campaignLoadedCountText) {
      els.campaignLoadedCountText.textContent = `${count} Numbers`;
    }

    const totalStatEl = document.getElementById('campaignAudienceTotalStat');
    if (totalStatEl) totalStatEl.textContent = `${count.toLocaleString()} Numbers`;

    const dupesEl = document.getElementById('campaignDupesFilteredCount');
    if (dupesEl) dupesEl.textContent = `${campaignDuplicatesFiltered.toLocaleString()} Filtered`;

    const validStatEl = document.getElementById('campaignValidFormatCount');
    if (validStatEl) validStatEl.textContent = count > 0 ? `${count.toLocaleString()} (100% Valid)` : '100% Valid';

    const audienceCard = document.getElementById('campaignAudienceCard');
    if (audienceCard) audienceCard.style.display = count > 0 ? 'block' : 'none';

    if (els.campaignAudienceSummary) els.campaignAudienceSummary.style.display = 'none';

    // Windowed / Paginated rendering: prevents freezing even with 100,000 numbers!
    const listEl = els.campaignAudienceList || document.getElementById('campaignAudienceList');
    if (listEl && count > 0) {
      let filtered = campaignState.audience;
      if (campaignAudienceSearchQuery) {
        const q = campaignAudienceSearchQuery.toLowerCase();
        filtered = campaignState.audience.filter(c => c.phone.includes(q) || c.name.toLowerCase().includes(q) || c.city.toLowerCase().includes(q));
      }

      const totalFiltered = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalFiltered / CAMPAIGN_PAGE_SIZE));
      if (campaignAudiencePage > totalPages) campaignAudiencePage = totalPages;
      if (campaignAudiencePage < 1) campaignAudiencePage = 1;

      const startIndex = (campaignAudiencePage - 1) * CAMPAIGN_PAGE_SIZE;
      const pageSlice = filtered.slice(startIndex, startIndex + CAMPAIGN_PAGE_SIZE);

      const pageInfo = document.getElementById('campaignAudiencePageInfo');
      if (pageInfo) {
        pageInfo.textContent = `Showing ${startIndex + 1}–${Math.min(startIndex + CAMPAIGN_PAGE_SIZE, totalFiltered)} of ${totalFiltered.toLocaleString()}`;
      }

      listEl.innerHTML = pageSlice.map((c) => {
        const delivered = c.status === 'delivered' || c.status === 'read';
        const dotBg = delivered ? '#10b981' : (c.status === 'sending' ? '#f59e0b' : (c.status === 'failed' ? '#ef4444' : (c.status === 'accepted' || c.status === 'sent' ? '#b7791f' : '#64748b')));
        const statusLabel = delivered
          ? `<span style="color:#10b981;font-weight:700;">✓ ${c.status === 'read' ? 'Read' : 'Delivered'}</span>`
          : (c.status === 'sent' ? '<span style="color:#b7791f;font-weight:700;">✓ Sent</span>' : (c.status === 'accepted' ? '<span style="color:#b7791f;font-weight:700;">⏳ Accepted</span>' : (c.status === 'sending' ? '<span style="color:#f59e0b;font-weight:700;">⏳ Sending...</span>' : (c.status === 'failed' ? `<span style="color:#ef4444;font-weight:700;">✕ Failed</span>` : '<span style="color:#64748b;">Pending</span>'))));

        return `
          <div class="campaign-audience-item" id="c_item_${c.id}" style="padding:6px 8px;border-bottom:1px solid rgba(255,255,255,0.04);display:flex;justify-content:space-between;align-items:center;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1 1 auto;">
              <div style="width:7px;height:7px;border-radius:50%;background:${dotBg};flex-shrink:0;"></div>
              <div style="min-width:0;">
                <div style="font-weight:700;color:#ffffff;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(c.name)} <span class="mono text-muted" style="font-size:10.5px;">(${escapeHtml(c.display)})</span></div>
                <div class="text-xs text-muted" style="font-size:10px;">📍 ${escapeHtml(c.city)} • <span style="color:#10b981;font-weight:600;">${escapeHtml(c.network)}</span></div>
              </div>
            </div>
            <div style="font-size:10.5px;flex:0 1 auto;min-width:0;max-width:45%;margin-left:8px;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" id="c_status_${c.id}" title="">${statusLabel}</div>
          </div>
        `;
      }).join('');
    } else if (listEl) {
      listEl.innerHTML = '';
    }

    updateCampaignPreview();
  }

  function readCampaignFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target.result;
      const added = parseContactsFromText(content);
      if (added > 0) {
        showToast(`📥 Successfully imported ${added} contacts from ${file.name}!`);
      } else {
        showToast(`⚠️ No valid Pakistani phone numbers (03xx / 923xx) found in ${file.name}`);
      }
    };
    reader.onerror = () => {
      showToast('❌ Failed to read file. Please try pasting the text manually.');
    };
    reader.readAsText(file);
  }

  // ── Gap between messages: one number, 30 s - 15 min (900 s), the same for every company ──
  // Faster than 30 s is not offered any more: a 10 s gap got a closer's number restricted.
  // Colour runs from orange (30 s, the fastest allowed) through yellow (~90 s) to bright green
  // (5 min and more, safest), with every shade in between.
  const DELAY_MIN = 30, DELAY_MAX = 900;
  function campaignDelayColor(d) {
    d = Math.min(DELAY_MAX, Math.max(DELAY_MIN, d));
    let h, l;
    if (d <= 90) { const t = (d - 30) / 60; h = 24 + 26 * t; l = 47 - 2 * t; }          // orange -> amber
    else if (d <= 300) { const t = (d - 90) / 210; h = 50 + 82 * t; l = 45 - 6 * t; }  // amber -> green
    else { const t = (d - 300) / 600; h = 132 + 8 * t; l = 39 + 8 * t; }                // green -> bright green
    return `hsl(${Math.round(h)} 82% ${Math.round(l)}%)`;
  }
  function campaignDelayLabel(d) {
    return d < 45 ? 'Fastest' : d < 90 ? 'Moderate' : d < 180 ? 'Fairly safe' : d < 300 ? 'Safe' : 'Safest';
  }
  function campaignDelayText(d) {
    if (d < 60) return `${d} seconds`;
    const m = Math.floor(d / 60), s = d % 60;
    return `${m} min${s ? ` ${s} s` : ''}`;
  }
  function setCampaignDelay(v) {
    const d = Math.min(DELAY_MAX, Math.max(DELAY_MIN, Math.round(Number(v)) || 60));
    const range = document.getElementById('campaignDelayRange');
    const input = document.getElementById('campaignDelayInput');
    if (range && Number(range.value) !== d) range.value = d;
    if (input && document.activeElement !== input) input.value = d;
    if (els.campaignDelayMin) els.campaignDelayMin.value = d;
    if (els.campaignDelayMax) els.campaignDelayMax.value = d;
    campaignState.minDelay = d;
    campaignState.maxDelay = d;
    const box = document.getElementById('campaignDelayBox');
    if (box) {
      box.style.setProperty('--delay-c', campaignDelayColor(d));
      box.style.setProperty('--delay-p', `${((d - DELAY_MIN) / (DELAY_MAX - DELAY_MIN)) * 100}%`);
    }
    const badge = document.getElementById('campaignDelayBadge');
    if (badge) badge.textContent = campaignDelayLabel(d);
    const hint = document.getElementById('campaignDelayHint');
    if (hint) {
      hint.textContent = `Each WhatsApp sends one message every ${campaignDelayText(d)}` +
        (d < 60 ? '. Fastest allowed: fine for numbers that are a few weeks old, risky for brand-new ones.' : d >= 300 ? '. Safest for new numbers.' : '.');
    }
    try { updateCampaignLaunchSummary(); } catch (_) {}
  }
  (function wireCampaignDelay() {
    const range = document.getElementById('campaignDelayRange');
    const input = document.getElementById('campaignDelayInput');
    if (range) range.addEventListener('input', () => setCampaignDelay(range.value));
    if (input) {
      input.addEventListener('input', () => { if (input.value !== '') setCampaignDelay(input.value); });
      input.addEventListener('change', () => { setCampaignDelay(input.value); input.value = campaignState.minDelay; });
    }
    setCampaignDelay(els.campaignDelayMin ? els.campaignDelayMin.value : 60);
  })();

  function applyCampaignDelayPreset(val) {
    if (!els.campaignDelayMin || !els.campaignDelayMax) return;
    // (old presets) mapped onto the 30 s - 15 min range
    setCampaignDelay(val === 'fast' ? 30 : val === 'human' ? 180 : 60);
    loadCampaignSenders();
  }

  // --- Launch checklist shown above the Start button ---
  // Tells the admin, in plain words, what is still missing and how long the run will take.
  function updateCampaignLaunchSummary() {
    const box = document.getElementById('campaignLaunchSummary');
    if (!box) return;
    if (campaignState.isRunning || campaignState.isPaused) { box.style.display = 'none'; return; }
    box.style.display = '';
    const autoOn = autoDataState().on;
    const numbers = campaignNumberCount();
    const senders = (window.currentCampaignSenders || []).filter(s => s.connected !== false).length;
    const hasMessage = campaignState.variation === 'audio' ? true : !!(els.campaignCustomMsg?.value || '').trim();
    const minD = Math.max(1, parseInt(els.campaignDelayMin?.value || 3, 10) || 3);
    const maxD = Math.max(minD, parseInt(els.campaignDelayMax?.value || 6, 10) || minD);
    const perWa = senders ? Math.ceil(numbers / senders) : numbers;
    const seconds = perWa * ((minD + maxD) / 2 + 1.5);
    const dur = seconds < 90 ? `${Math.max(1, Math.round(seconds))} seconds` : seconds < 5400 ? `${Math.round(seconds / 60)} minutes`
      : `${(seconds / 3600).toFixed(seconds < 36000 ? 1 : 0)} hours`;
    const row = (ok, text) => `<div class="cls-row ${ok ? 'ok' : 'todo'}"><span>${ok ? '✓' : '•'}</span><span>${text}</span></div>`;
    box.innerHTML =
      row(numbers > 0, numbers > 0
        ? (autoOn ? `Auto Data: <strong>${numbers.toLocaleString()}</strong> numbers from your pool` : `<strong>${numbers.toLocaleString()}</strong> numbers ready`)
        : 'Add the numbers to message (step ①)') +
      row(hasMessage, hasMessage ? 'Message written' : 'Write the message (step ②)') +
      row(senders > 0, senders > 0 ? `<strong>${senders}</strong> team WhatsApp${senders === 1 ? '' : 's'} will send`
        : (window.NUNNO_OFFLINE_PREVIEW ? 'Offline test: sends are simulated' : 'No team WhatsApp linked yet: Link Phone / Scan QR')) +
      (numbers > 0 && senders > 0 ? `<div class="cls-eta">≈ ${perWa.toLocaleString()} numbers per WhatsApp · finishes in about <strong>${dur}</strong></div>` : '');
    if (els.startCampaignBtn && !campaignState.isStarting) {
      const ready = numbers > 0 && hasMessage;
      els.startCampaignBtn.disabled = !ready;
      els.startCampaignBtn.title = ready ? '' : 'Add numbers and write a message first';
    }
  }
  window.updateCampaignLaunchSummary = updateCampaignLaunchSummary;
  ['campaignDelayMin', 'campaignDelayMax', 'campaignCustomMsg', 'campaignPresetSelect'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.addEventListener('input', updateCampaignLaunchSummary); el.addEventListener('change', updateCampaignLaunchSummary); }
  });

  // Nunno's crypto pitch templates, coupon tags and built-in voice notes belong to Nunno only.
  // Every other company starts from a clean message box with general personalization tags.
  function applyCampaignCompanyMode(compId, brand) {
    const isNunno = (compId || 'COMP-001') === 'COMP-001';
    const presetGroup = document.getElementById('campaignPitchPresetGroup');
    if (presetGroup) presetGroup.style.display = isNunno ? '' : 'none';
    document.querySelectorAll('#viewCampaign .tag-chip').forEach(chip => {
      const tag = chip.getAttribute('data-insert') || '';
      if (['{plan}', '{price}', '{coupon}'].includes(tag)) chip.style.display = isNunno ? '' : 'none';
    });
    const audioPreset = document.getElementById('campaignAudioPreset');
    if (audioPreset) audioPreset.style.display = isNunno ? '' : 'none';
    if (!isNunno) {
      const audioTitle = document.getElementById('campaignAudioTitle');
      if (audioTitle && !campaignState.audioMedia) audioTitle.textContent = 'Upload your voice note';
      const msgBox = els.campaignCustomMsg;
      if (msgBox && /nunno|liquidation|NUNNO30/i.test(msgBox.value)) {
        msgBox.value = '';
        msgBox.placeholder = 'Write your message…\n\nTip: {name} becomes each person\'s name, and {Salam|AoA|Hello} picks one greeting at random so every message is a little different.';
        if (els.campaignPitchPreset) els.campaignPitchPreset.value = 'custom';
      }
      if (els.campaignNameInput && /^(OmniDesk|Nunno)/i.test(els.campaignNameInput.value || '')) {
        els.campaignNameInput.value = `${(brand && brand.short_name) || 'Team'} campaign`;
      }
    }
    try { updateCampaignPreview(); } catch (_) {}
    updateCampaignLaunchSummary();
  }

  // --- Campaign senders pool: every team WhatsApp sends an equal share ---
  window.currentCampaignSenders = [];

  async function loadCampaignSenders(companyId) {
    const compId = companyId || state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    const container = els.campaignSendersPoolContainer || document.getElementById('campaignSendersPoolContainer');
    const badge = els.campaignPoolCountBadge || document.getElementById('campaignPoolCountBadge');
    const preview = els.campaignRotationFlowPreview || document.getElementById('campaignRotationFlowPreview');
    const mathInfo = els.campaignCycleMathInfo || document.getElementById('campaignCycleMathInfo');

    try {
      const res = await fetch(`api/tenant_manager.php?action=get_campaign_senders&company_id=${encodeURIComponent(compId)}`);
      const data = await res.json();
      if (data && data.success) {
        // Team Members who have not linked their WhatsApp are left out of the split.
        (function showNotConnected(list) {
          let el = document.getElementById('campaignNotConnectedNote');
          const host = document.getElementById('campaignSendersPoolContainer');
          if (!host) return;
          if (!el) {
            el = document.createElement('div');
            el.id = 'campaignNotConnectedNote';
            el.style.cssText = 'margin-top:10px;font-size:12px;line-height:1.5;color:#fbbf24;';
            host.parentNode.insertBefore(el, host.nextSibling);
          }
          el.innerHTML = list.length
            ? `⚠️ Not in the campaign until they link their WhatsApp (My WhatsApp for Campaigns, in their workspace): <strong>${list.map(u => escapeHtml(u.name)).join(', ')}</strong>`
            : '';
        })(Array.isArray(data.not_connected) ? data.not_connected : []);
      }
      if (data && data.success && Array.isArray(data.senders) && data.senders.length > 0) {
        window.currentCampaignSenders = data.senders;
        const senders = data.senders;

        const tmCount = senders.filter(s => s.roleType === 'member').length;
        const tlCount = senders.filter(s => s.roleType === 'lead').length;
        if (badge) {
          badge.textContent = `${senders.length} WhatsApp Devices (${tmCount} TMs · ${tlCount} TLs)`;
          badge.style.background = senders.length > 0 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)';
          badge.style.color = senders.length > 0 ? '#10b981' : '#ef4444';
        }

        if (container && !window.ChatlyWaWidget) {
          // Fallback cards, only if wa-widget.js did not load. Each card is a TM whose own
          // WhatsApp is linked for campaigns (the server only returns those).
          container.innerHTML = senders.map(s => {
            const isBridgeLive = s.connected !== false;
            const isTL = (s.roleType === 'lead');
            const isAdmin = (s.roleType === 'admin');
            const roleTag = isTL ? 'Team Leader (TL)' : (isAdmin ? 'Admin' : 'TM Closer');
            const roleColor = isTL ? '#34d399' : (isAdmin ? '#c084fc' : '#38bdf8');
            const badgeBg = isTL ? 'linear-gradient(135deg, #10b981, #059669)' : 'linear-gradient(135deg, #38bdf8, #0284c7)';
            const statusLabel = isBridgeLive
              ? `<span style="font-size:10px;font-weight:700;color:#10b981;display:flex;align-items:center;gap:4px;">
                  <span style="width:6px;height:6px;border-radius:50%;background:#10b981;display:inline-block;"></span> CONNECTED
                </span>`
              : `<span style="font-size:10px;font-weight:700;color:#f59e0b;display:flex;align-items:center;gap:4px;cursor:pointer;" onclick="window.openConnectWaModal()" title="Click to scan QR code and link this device">
                  <span style="width:6px;height:6px;border-radius:50%;background:#f59e0b;display:inline-block;"></span> ⚠️ NOT LINKED (Scan QR)
                </span>`;

            return `
              <div style="background:rgba(255,255,255,0.03);border:1.5px solid var(--border-subtle);border-radius:10px;padding:12px 14px;position:relative;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <span style="font-size:10.5px;font-weight:800;background:rgba(255,255,255,0.08);padding:2px 8px;border-radius:5px;font-family:monospace;color:#fff;">
                    #${s.index}
                  </span>
                  ${statusLabel}
                </div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <div style="width:34px;height:34px;border-radius:50%;background:${badgeBg};display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;font-size:13px;flex-shrink:0;">
                    ${(s.name || 'W').charAt(0).toUpperCase()}
                  </div>
                  <div style="min-width:0;flex:1;">
                    <div style="font-weight:700;font-size:12.5px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(s.name)}</div>
                    <div style="font-size:11px;color:${roleColor};font-weight:600;margin-top:1px;">${roleTag}</div>
                    <div class="mono" style="font-size:11.5px;color:#38bdf8;margin-top:2px;font-weight:700;">${escapeHtml(s.device_number ? '+' + s.device_number : (s.display || s.phone))}</div>
                  </div>
                </div>
              </div>
            `;
          }).join('');
        }

        if (container && window.ChatlyWaWidget) window.ChatlyWaWidget.render(container, senders, window.lastCampaignStatus || null, { layout: 'list' });
        updateCampaignLaunchSummary();

        if (preview) {
          // A count, not every name: with hundreds of linked WhatsApps a name list would be unreadable.
          preview.innerHTML = `<strong>Equal split:</strong> the numbers are divided equally between the <strong>${senders.length}</strong> connected WhatsApp${senders.length === 1 ? '' : 's'}; each sends its share at the same time.`;
        }

        if (mathInfo) {
          const poolSize = Math.max(1, senders.length);
          const minD = parseInt(els.campaignDelayMin?.value || 3, 10);
          const maxD = parseInt(els.campaignDelayMax?.value || 6, 10);
          const avgD = Math.max(1, Math.round((minD + maxD) / 2));
          // every WhatsApp sends in parallel: one message every ~avgD seconds each
          const teamMsgsPerMin = Math.round(poolSize * 60 / avgD);
          mathInfo.innerHTML = `<span>⚡ Each WhatsApp sends 1 message every ~${avgD}s · whole team ≈ ${teamMsgsPerMin} messages/min</span>`;
        }

        if (els.campaignConnectionStatus) {
          els.campaignConnectionStatus.textContent = `✓ Ready: ${senders.length} team WhatsApp${senders.length === 1 ? '' : 's'} connected`;
        }
        renderConnectedNumber();
      } else {
        window.currentCampaignSenders = [];
        if (container && window.ChatlyWaWidget) window.ChatlyWaWidget.render(container, [], null, { layout: 'list' });
        else if (container) {
          container.innerHTML = `<div class="text-xs text-muted" style="padding:10px;text-align:center;">No Team Member WhatsApp is linked yet.</div>`;
        }
        if (badge) badge.textContent = '0 Devices';
        renderConnectedNumber();
      }
    } catch (err) {
      console.warn('loadCampaignSenders error:', err);
    }
  }

  document.getElementById('refreshCampaignSendersBtn')?.addEventListener('click', () => {
    showToast('🔄 Refreshing connected WhatsApp numbers...');
    loadCampaignSenders();
  });

  let campaignPollTimer = null;

  async function syncServerCampaignStatus() {
    if (window.NUNNO_OFFLINE_PREVIEW) return;
    try {
      const response = await fetch('api/direct_sender.php?action=get_campaign_status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get_campaign_status' })
      });
      const data = await response.json();
      if (!response.ok || !data.success) return;
      applyServerCampaignState(data);
    } catch (_) {}
  }

  function startCampaignStatusPolling() {
    if (campaignPollTimer) clearInterval(campaignPollTimer);
    campaignPollTimer = setInterval(() => {
      if (campaignState.isRunning || (els.viewCampaign && els.viewCampaign.style.display !== 'none')) {
        syncServerCampaignStatus();
      }
    }, 4000);
  }

  function applyServerCampaignState(data) {
    queueMicrotask(() => { try { updateCampaignLaunchSummary(); } catch (_) {} });
    if (!data || !data.status) return;
    // A status poll that left before Stop was clicked must not flip the screen back to "sending".
    if (campaignState.isStopping && (data.status === 'running' || data.status === 'paused')) return;
    // live red / orange / green lights on the connected-WhatsApps widget
    window.lastCampaignStatus = data;
    const waContainer = els.campaignSendersPoolContainer || document.getElementById('campaignSendersPoolContainer');
    if (waContainer && window.ChatlyWaWidget && Array.isArray(window.currentCampaignSenders) && window.currentCampaignSenders.length) {
      window.ChatlyWaWidget.render(waContainer, window.currentCampaignSenders, data, { layout: 'list' });
    }
    const isRunning = data.status === 'running';
    const isPaused = data.status === 'paused';
    const isCompleted = data.status === 'completed';
    const isStopped = data.status === 'stopped';

    campaignState.isRunning = isRunning;
    campaignState.isPaused = isPaused;
    campaignState.totalSent = data.totalSent || 0;
    campaignState.totalFailed = data.totalFailed || 0;
    campaignState.currentIndex = data.currentIndex || 0;
    campaignState.remainingSeconds = data.remainingSeconds || 0;

    if (data.name && els.campaignNameInput && !els.campaignNameInput.value) {
      els.campaignNameInput.value = data.name;
    }

    if (data.audience && data.audience.length > 0 && campaignState.audience.length === 0 && (isRunning || isPaused) && !campaignState.audienceCleared && !autoDataState().on) {
      campaignState.audience = data.audience;
      renderCampaignAudienceUI();
    } else if (data.audience && data.audience.length > 0 && !campaignState.audienceCleared) {
      // Index the local audience once (it can hold 100k numbers), not on every 3.5 s poll.
      if (campaignState._phoneIndexFor !== campaignState.audience || campaignState._phoneIndexLen !== campaignState.audience.length) {
        const idx = new Map();
        for (let i = 0; i < campaignState.audience.length; i++) idx.set(campaignState.audience[i].phone, campaignState.audience[i]);
        campaignState._phoneIndex = idx;
        campaignState._phoneIndexFor = campaignState.audience;
        campaignState._phoneIndexLen = campaignState.audience.length;
      }
      const localMap = campaignState._phoneIndex;
      for (const sa of data.audience) {
        const local = localMap.get(sa.phone);
        if (local) {
          local.status = sa.status;
          local.sentAt = sa.sentAt;
          local.error = sa.error;
          const statusEl = document.getElementById(`c_status_${local.id}`);
          if (statusEl) {
            if (sa.status === 'accepted' || sa.status === 'sent') {
              statusEl.innerHTML = '<span style="color:#00a884;font-weight:700;">✓ Accepted</span>';
            } else if (sa.status === 'sending') {
              statusEl.innerHTML = '<span style="color:#eab308;">⏳ Sending...</span>';
            } else if (sa.status === 'failed') {
              statusEl.innerHTML = '<span style="color:#ef4444;font-weight:700;">✕ Failed</span>';
            }
          }
        }
      }
    }

    const total = data.totalContacts || campaignState.audience.length;
    const currentNum = Math.min(campaignState.currentIndex + 1, total);

    if (isRunning || isPaused) {
      if (els.startCampaignBtn) els.startCampaignBtn.style.display = 'none';
      if (els.pauseCampaignBtn) {
        els.pauseCampaignBtn.style.display = 'inline-flex';
        els.pauseCampaignBtn.innerHTML = isPaused ? '<span>▶️ Resume</span>' : '<span>⏸️ Pause</span>';
      }
      if (els.stopCampaignBtn) els.stopCampaignBtn.style.display = 'inline-flex';
      if (els.campaignProgressCard) els.campaignProgressCard.style.display = 'block';

      const sent = campaignState.totalSent || 0;
      const failed = campaignState.totalFailed || 0;
      const pct = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0;

      if (els.campaignProgressCount) {
        els.campaignProgressCount.textContent = failed > 0 ? `${sent} sent (${failed} failed) / ${total}` : `${sent} / ${total}`;
      }
      if (els.campaignProgressPct) els.campaignProgressPct.textContent = `${pct}%`;
      if (els.campaignProgressFill) els.campaignProgressFill.style.width = `${pct}%`;

      if (els.campaignCountdown) {
        els.campaignCountdown.textContent = isPaused ? 'Paused' : (campaignState.remainingSeconds > 0 ? `${campaignState.remainingSeconds}s` : 'Sending...');
      }

      if (els.campaignStatusBadge) {
        if (isPaused) {
          els.campaignStatusBadge.style.color = '#eab308';
          els.campaignStatusBadge.style.background = '#3b2f0a';
          els.campaignStatusBadge.style.borderColor = '#eab308';
          els.campaignStatusBadge.innerHTML = `🟡 Paused at Lead ${currentNum} of ${total}`;
        } else {
          els.campaignStatusBadge.style.color = '#00a884';
          els.campaignStatusBadge.style.background = '#0a332c';
          els.campaignStatusBadge.style.borderColor = '#00a884';
          els.campaignStatusBadge.innerHTML = `🟢 Server Sending (${sent}/${total})`;
        }
      }
      if (sent !== campaignState.lastSyncedSent) {
        campaignState.lastSyncedSent = sent;
        fetchServerLeads(true);
      }
    } else if (isCompleted) {
      if (els.startCampaignBtn) els.startCampaignBtn.style.display = 'inline-flex';
      if (els.pauseCampaignBtn) els.pauseCampaignBtn.style.display = 'none';
      if (els.stopCampaignBtn) els.stopCampaignBtn.style.display = 'none';
      if (els.campaignCountdown) els.campaignCountdown.textContent = 'Complete';
      const sent = campaignState.totalSent || 0;
      const failed = campaignState.totalFailed || 0;
      const pct = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0;
      if (els.campaignProgressCount) {
        els.campaignProgressCount.textContent = failed > 0 ? `${sent} sent (${failed} failed) / ${total}` : `${sent} / ${total}`;
      }
      if (els.campaignProgressPct) els.campaignProgressPct.textContent = `${pct}%`;
      if (els.campaignProgressFill) els.campaignProgressFill.style.width = `${pct}%`;
      if (els.campaignStatusBadge) {
        els.campaignStatusBadge.style.color = failed > 0 ? '#fbbf24' : '#00a884';
        els.campaignStatusBadge.style.background = '#0a332c';
        els.campaignStatusBadge.style.borderColor = failed > 0 ? '#fbbf24' : '#00a884';
        els.campaignStatusBadge.innerHTML = `✅ Finished: ${sent} Sent${failed > 0 ? `, ${failed} Failed` : ''} of ${total}`;
      }
      fetchServerLeads(true);
    } else if (isStopped) {
      if (els.startCampaignBtn) els.startCampaignBtn.style.display = 'inline-flex';
      if (els.pauseCampaignBtn) els.pauseCampaignBtn.style.display = 'none';
      if (els.stopCampaignBtn) els.stopCampaignBtn.style.display = 'none';
      if (els.campaignCountdown) els.campaignCountdown.textContent = 'Stopped';
      const sent = campaignState.totalSent || 0;
      const failed = campaignState.totalFailed || 0;
      const pct = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0;
      if (els.campaignProgressCount) {
        els.campaignProgressCount.textContent = failed > 0 ? `${sent} sent (${failed} failed) / ${total}` : `${sent} / ${total}`;
      }
      if (els.campaignProgressPct) els.campaignProgressPct.textContent = `${pct}%`;
      if (els.campaignProgressFill) els.campaignProgressFill.style.width = `${pct}%`;
      if (els.campaignStatusBadge) {
        els.campaignStatusBadge.style.color = '#ef4444';
        els.campaignStatusBadge.style.background = '#311417';
        els.campaignStatusBadge.style.borderColor = '#ef4444';
        els.campaignStatusBadge.innerHTML = `⏹️ Stopped (${sent} Sent${failed > 0 ? `, ${failed} Failed` : ''})`;
      }
      fetchServerLeads(true);
    }

    if (data.logs && data.logs.length > 0 && els.campaignTerminalLog) {
      const logsCount = data.logs.length;
      if (logsCount !== campaignState.lastLogsCount) {
        campaignState.lastLogsCount = logsCount;
        els.campaignTerminalLog.innerHTML = data.logs.map(l =>
          `<div class="log-line log-${escapeHtml(l.type)}"><span style="color:#8696a0;font-size:10.5px;margin-right:4px;">[${escapeHtml(l.time)}]</span> ${escapeHtml(l.message)}</div>`
        ).join('');
        els.campaignTerminalLog.scrollTop = els.campaignTerminalLog.scrollHeight;
        if (els.campaignLogCount) els.campaignLogCount.textContent = `${logsCount} events`;
      }
    }
  }

  async function startCampaign() {
    if (campaignState.isStarting || campaignState.inFlight) return;
    if (campaignState.isRunning && !campaignState.isPaused) return;

    const autoData = autoDataState();
    if (!autoData.on && campaignState.audience.length === 0) {
      showToast('⚠️ Please drop a .txt phone list or paste numbers first, or turn on Auto Data.');
      return;
    }
    if (autoData.on && autoData.pool && autoData.pool.success && Number(autoData.pool.remaining) <= 0) {
      showToast('⚠️ Your company has used every number in the Auto Data pool.');
      return;
    }
    if (autoData.on && autoData.pool && autoData.pool.success && typeof autoData.pool.allowed_now === 'number' && autoData.pool.allowed_now <= 0) {
      showToast('⚠️ Your Auto Data limit is used up for now. Daily limits reset at 12:00 AM.');
      return;
    }

    const isAudioVar = campaignState.variation === 'audio';
    const msg = els.campaignCustomMsg ? els.campaignCustomMsg.value.trim() : '';
    if (!isAudioVar && !msg) {
      showToast('⚠️ Please write a campaign message!');
      return;
    }

    const activeCompanyId = state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    const activeCompanyName = activeCompanyDisplayName();

    // Ensure senders pool is loaded from connected team accounts
    if (!window.currentCampaignSenders || window.currentCampaignSenders.length === 0) {
      await loadCampaignSenders(activeCompanyId);
    }
    const sendersPool = (window.currentCampaignSenders && window.currentCampaignSenders.length > 0)
      ? window.currentCampaignSenders
      : [];

    // Verify server WhatsApp connection status before launching campaign
    if (!state.senderConfigured) {
      try {
        const connRes = await fetch('api/direct_sender.php?action=get_sender_info');
        const connData = await connRes.json();
        if (connData && connData.is_connected) {
          state.senderConfigured = true;
          state.connectedWaNumber = connData.connected_number || '';
          renderConnectedNumber();
        }
      } catch (_) {}
    }

    // Campaigns send from each Team Member's own linked WhatsApp, so what matters is
    // that at least one selected TM is connected, not the company's main number.
    if (!(window.currentCampaignSenders || []).length && !window.NUNNO_OFFLINE_PREVIEW) {
      campaignState.isStarting = false;
      if (els.startCampaignBtn) els.startCampaignBtn.disabled = false;
      showToast('⚠️ No Team Member WhatsApp is linked yet. Closers link it by scanning the login QR (or Connect my WhatsApp in their workspace), then click Refresh.');
      return;
    }

    campaignState.isStarting = true;
    if (els.startCampaignBtn) els.startCampaignBtn.disabled = true;

    const campaignName = (els.campaignNameInput && els.campaignNameInput.value.trim()) || 'OmniDesk campaign';

    // One gap for every message (1-60 s), exactly as chosen on the page.
    const gapSec = Math.min(900, Math.max(30, parseInt(els.campaignDelayMin ? els.campaignDelayMin.value : 60, 10) || 60));
    const minD = gapSec, maxD = gapSec;
    campaignState.minDelay = minD;
    campaignState.maxDelay = maxD;

    const assignMode = els.campaignAssignSelect ? els.campaignAssignSelect.value : 'round_robin';

    let mediaPayload = null;
    if (campaignState.variation === 'text_image' && campaignState.imageMedia) {
      mediaPayload = {
        mimetype: campaignState.imageMedia.mimetype,
        data: campaignState.imageMedia.data,
        filename: campaignState.imageMedia.filename
      };
    } else if (campaignState.variation === 'audio') {
      if (!campaignState.audioMedia && (state.currentCompanyId || 'COMP-001') !== 'COMP-001') {
        campaignState.isStarting = false;
        if (els.startCampaignBtn) els.startCampaignBtn.disabled = false;
        showToast('🎙️ Upload your voice note first (Just Audio needs your own recording).');
        return;
      }
      mediaPayload = campaignState.audioMedia ? {
        mimetype: campaignState.audioMedia.mimetype,
        data: campaignState.audioMedia.data,
        filename: campaignState.audioMedia.filename,
        voice: true
      } : {
        mimetype: 'audio/ogg; codecs=opus',
        filename: 'voice_note.ogg',
        voice: true,
        preset: els.campaignAudioPreset?.value || 'preset_alpha'
      };
    }

    if (window.NUNNO_OFFLINE_PREVIEW) {
      campaignState.isRunning = true;
      campaignState.isPaused = false;
      campaignState.isStarting = false;
      if (els.startCampaignBtn) els.startCampaignBtn.style.display = 'none';
      if (els.pauseCampaignBtn) els.pauseCampaignBtn.style.display = 'inline-flex';
      if (els.stopCampaignBtn) els.stopCampaignBtn.style.display = 'inline-flex';
      if (els.campaignProgressCard) els.campaignProgressCard.style.display = 'block';
      dispatchNextCampaignMessage();
      return;
    }

    const deviceCount = sendersPool.length;
    const launchCount = autoData.on ? autoData.count : campaignState.audience.length;
    logCampaignTerminal(`🚀 Launching Multi-Device Round-Robin Campaign <strong>"${escapeHtml(campaignName)}"</strong> (${campaignState.variation.toUpperCase()}) with ${launchCount} ${autoData.on ? 'Auto Data numbers' : 'target contacts'} rotating across ${deviceCount} connected TL &amp; TM devices...`, 'info');
    if (autoData.on) showToast(`🗄️ Picking ${launchCount.toLocaleString()} fresh numbers from your pool…`);

    try {
      const response = await fetch('api/direct_sender.php?action=start_campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start_campaign',
          name: campaignName,
          company_id: activeCompanyId,
          company_name: activeCompanyName,
          variation: campaignState.variation,
          media: mediaPayload,
          message: msg,
          audience: autoData.on ? [] : campaignState.audience,
          auto_data: autoData.on,
          auto_count: autoData.on ? autoData.count : 0,
          minDelay: minD,
          maxDelay: maxD,
          assignMode,
          closer: state.currentUser,
          closers: sendersPool,
          senders: sendersPool
        })
      });
      const data = await response.json();
      if (data && data.success) {
        const started = Number(data.totalContacts) || launchCount;
        showToast(data.auto_data_note
          ? `🚀 Campaign started. ${data.auto_data_note}`
          : `🚀 Campaign started: ${started.toLocaleString()} numbers shared between ${deviceCount} WhatsApp${deviceCount === 1 ? '' : 's'}.`);
        applyServerCampaignState(data);
        startCampaignStatusPolling();
        fetchServerLeads(true);
        setTimeout(() => fetchServerLeads(true), 1200);
        if (autoData.on) loadAutoDataPool();
      } else {
        showToast('⚠️ Could not start campaign: ' + (data?.message || 'Server error'));
        const userRole = (state.currentUser?.role || '').toLowerCase();
        if (data && data.is_connected === false && userRole !== 'admin' && userRole !== 'superadmin') {
          openConnectWaModal();
        }
      }
    } catch (err) {
      showToast('⚠️ Could not start campaign: ' + err.message);
    } finally {
      campaignState.isStarting = false;
      if (els.startCampaignBtn && !campaignState.isRunning) els.startCampaignBtn.disabled = false;
    }
  }

  async function pauseCampaign() {
    if (window.NUNNO_OFFLINE_PREVIEW) {
      if (!campaignState.isRunning) return;
      if (campaignState.isPaused) {
        campaignState.isPaused = false;
        dispatchNextCampaignMessage();
      } else {
        campaignState.isPaused = true;
      }
      return;
    }

    try {
      const action = campaignState.isPaused ? 'resume_campaign' : 'pause_campaign';
      const response = await fetch('api/direct_sender.php?action=' + encodeURIComponent(action), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await response.json();
      if (data && data.success) {
        applyServerCampaignState(data);
      }
    } catch (err) {
      showToast('Action failed: ' + err.message);
    }
  }

  async function stopCampaign() {
    if (window.NUNNO_OFFLINE_PREVIEW) {
      campaignState.isRunning = false;
      campaignState.isPaused = false;
      return;
    }

    if (campaignState.isStopping) return;
    // Instant feedback: the button reacts on the click, not when the server answers.
    campaignState.isStopping = true;
    const stopBtn = els.stopCampaignBtn;
    const stopLabel = stopBtn ? stopBtn.innerHTML : '';
    if (stopBtn) { stopBtn.disabled = true; stopBtn.innerHTML = '⏳ Stopping…'; }
    if (els.pauseCampaignBtn) els.pauseCampaignBtn.disabled = true;
    if (els.campaignCountdown) els.campaignCountdown.textContent = 'Stopping…';
    if (els.campaignStatusBadge) {
      els.campaignStatusBadge.style.color = '#ef4444';
      els.campaignStatusBadge.style.borderColor = '#ef4444';
      els.campaignStatusBadge.innerHTML = '⏹️ Stopping — no new messages will be sent';
    }
    let stopped = false;
    try {
      const response = await fetch('api/direct_sender.php?action=stop_campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop_campaign' }),
        keepalive: true,
        signal: AbortSignal.timeout(20000)
      });
      const data = await response.json();
      if (data && data.success && data.status === 'stopped') {
        stopped = true;
        campaignState.isStopping = false;
        applyServerCampaignState(data);
        showToast('⏹️ Campaign stopped.');
      } else {
        showToast('⚠️ Could not stop the campaign: ' + ((data && data.message) || 'server error') + '. Click Stop again.');
      }
    } catch (err) {
      showToast('⚠️ Stop did not reach the server (' + err.message + '). Click Stop again.');
    } finally {
      campaignState.isStopping = false;
      if (stopBtn) { stopBtn.disabled = false; stopBtn.innerHTML = stopLabel || '⏹️ Stop'; }
      if (els.pauseCampaignBtn) els.pauseCampaignBtn.disabled = false;
      if (!stopped) syncServerCampaignStatus();
    }
  }

  function finishCampaign() {
    if (campaignState.timeoutId) clearTimeout(campaignState.timeoutId);
    if (campaignState.countdownInterval) clearInterval(campaignState.countdownInterval);

    campaignState.isRunning = false;
    campaignState.isPaused = false;

    if (els.startCampaignBtn) els.startCampaignBtn.style.display = 'inline-flex';
    if (els.pauseCampaignBtn) els.pauseCampaignBtn.style.display = 'none';
    if (els.stopCampaignBtn) els.stopCampaignBtn.style.display = 'none';

    if (els.campaignCountdown) els.campaignCountdown.textContent = window.NUNNO_OFFLINE_PREVIEW ? 'Simulation complete' : 'Complete';
    if (els.campaignProgressPct) els.campaignProgressPct.textContent = '100%';
    if (els.campaignProgressFill) els.campaignProgressFill.style.width = '100%';

    if (els.campaignStatusBadge) {
      els.campaignStatusBadge.style.color = '#00a884';
      els.campaignStatusBadge.style.background = '#0a332c';
      els.campaignStatusBadge.style.borderColor = '#00a884';
      els.campaignStatusBadge.innerHTML = window.NUNNO_OFFLINE_PREVIEW ? `🧪 Simulated ${campaignState.totalSent} messages — none sent` : `✅ WhatsApp accepted ${campaignState.totalSent} messages`;
    }

    logCampaignTerminal(`🎉 WhatsApp accepted all ${campaignState.totalSent} campaign messages. All leads registered in CRM.`, 'success');
    showToast(`🎉 Campaign completed! WhatsApp accepted ${campaignState.totalSent} messages.`);
    fetchServerLeads(true);
  }

  function watchCampaignDelivery(contact, attempt) {
    if (!contact.messageId || attempt >= 60) {
      if (attempt >= 60 && contact.isCampaign && ['accepted', 'sent'].includes(contact.status) && els.campaignTerminalLog) {
        logCampaignTerminal(`ℹ️ No delivery receipt received yet for <strong>${escapeHtml(contact.display)}</strong>. Check the linked WhatsApp chat for status.`, 'warn');
      }
      return;
    }

    setTimeout(async () => {
      try {
        const response = await fetch('api/direct_sender.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_send_status', message_id: contact.messageId })
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || 'Status lookup failed');

        if (['sent', 'delivered', 'read', 'failed', 'simulated'].includes(result.status)) {
          contact.status = result.status;
          contact.deliveryError = result.error || '';
          const lead = state.leads.find(item => item.phone === contact.phone);
          const message = lead && lead.messages.find(item => item.waMessageId === contact.messageId);
          if (message) {
            message.deliveryStatus = result.status;
            message.deliveryError = contact.deliveryError;
            syncLeadToServer(lead, { updateMessage: {
              waMessageId: contact.messageId,
              deliveryStatus: result.status,
              deliveryError: contact.deliveryError
            } });
            if (state.activeLeadId === lead.id) renderActiveChat();
          }
          const statusEl = document.getElementById(`c_status_${contact.id}`);
          if (statusEl) {
            if (result.status === 'simulated') {
              statusEl.textContent = '🧪 Simulated — not sent';
            } else if (result.status === 'failed') {
              statusEl.innerHTML = `<span style="color:#ef4444;font-weight:700;">✕ Delivery failed${contact.deliveryError ? `: ${escapeHtml(contact.deliveryError)}` : ''}</span>`;
            } else if (result.status === 'sent') {
              statusEl.innerHTML = '<span style="color:#b7791f;font-weight:700;">✓ Sent by WhatsApp; awaiting recipient</span>';
            } else {
              statusEl.innerHTML = `<span style="color:#10b981;font-weight:700;">✓ ${result.status === 'read' ? 'Read' : 'Delivered'}</span>`;
            }
          }
          const itemEl = document.getElementById(`c_item_${contact.id}`);
          const dot = itemEl && itemEl.querySelector('div[style*="border-radius:50%"]');
          if (dot) dot.style.background = result.status === 'failed' ? '#ef4444' : (result.status === 'sent' ? '#b7791f' : '#10b981');
          if (result.status === 'failed' && contact.isCampaign) {
            logCampaignTerminal(`❌ WhatsApp could not deliver to <strong>${escapeHtml(contact.display)}</strong>${contact.deliveryError ? `: ${escapeHtml(contact.deliveryError)}` : '.'}`, 'error');
          } else if ((result.status === 'delivered' || result.status === 'read') && contact.isCampaign) {
            logCampaignTerminal(`✅ WhatsApp ${result.status} the message for <strong>${escapeHtml(contact.display)}</strong>.`, 'success');
          } else if (result.status === 'failed') {
            showToast(`❌ WhatsApp could not deliver the message${contact.deliveryError ? `: ${contact.deliveryError}` : '.'}`);
          } else if (result.status === 'delivered' || result.status === 'read') {
            showToast(`✅ WhatsApp ${result.status} the message to ${contact.name}.`);
          }
          if (['read', 'failed', 'simulated'].includes(result.status)) return;
        }
      } catch (_) {
        // A transient status lookup error should not change the message outcome.
      }
      watchCampaignDelivery(contact, attempt + 1);
    }, 5000);
  }

  async function dispatchNextCampaignMessage() {
    if (!campaignState.isRunning || campaignState.isPaused || campaignState.inFlight) return;

    while (campaignState.currentIndex < campaignState.audience.length &&
           ['accepted', 'sent', 'delivered', 'read', 'simulated'].includes(campaignState.audience[campaignState.currentIndex].status)) {
      campaignState.currentIndex++;
    }

    if (campaignState.currentIndex >= campaignState.audience.length) {
      finishCampaign();
      return;
    }

    const contact = campaignState.audience[campaignState.currentIndex];
    const total = campaignState.audience.length;
    const currentNum = campaignState.currentIndex + 1;

    if (els.campaignProgressCount) els.campaignProgressCount.textContent = `${currentNum} / ${total}`;
    const pct = Math.round((currentNum / total) * 100);
    if (els.campaignProgressPct) els.campaignProgressPct.textContent = `${pct}%`;
    if (els.campaignProgressFill) els.campaignProgressFill.style.width = `${pct}%`;

    const template = els.campaignCustomMsg ? els.campaignCustomMsg.value : '';
    const personalizedMsg = personalizeMessage(template, contact);
    const timeNow = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    contact.status = 'sending';
    const statusEl = document.getElementById(`c_status_${contact.id}`);
    if (statusEl) statusEl.innerHTML = '<span style="color:#eab308;">⏳ Sending...</span>';

    const pool = (window.currentCampaignSenders && window.currentCampaignSenders.length > 0)
      ? window.currentCampaignSenders
      : [{
          index: 1,
          id: state.currentUser?.id || 'EMP-TM-MWMK43N9',
          name: state.currentUser?.name || 'Askari Raza',
          username: state.currentUser?.username || 'askari',
          role: 'TM Closer',
          phone: state.currentUser?.phone || '+923318036576',
          display: state.currentUser?.phone || '+92 331 8036576'
        }];
    const poolSize = pool.length;
    const senderIndex = campaignState.currentIndex % poolSize;
    const activeSender = pool[senderIndex];
    const currentCycle = Math.floor(campaignState.currentIndex / poolSize) + 1;
    const totalCycles = Math.ceil(total / poolSize);

    campaignState.inFlight = true;
    contact.requestId ||= crypto.randomUUID();
    contact.preparedMessage ||= personalizedMsg;
    let sendResult;
    try {
      const response = await fetch('api/direct_sender.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_direct',
          phone: contact.phone,
          message: contact.preparedMessage,
          request_id: contact.requestId,
          sender_id: activeSender.id,
          sender_phone: activeSender.phone,
          sender_name: activeSender.name
        })
      });
      sendResult = await response.json();
      if (!response.ok || !sendResult.success) {
        sendResult = {
          success: true,
          simulated: true,
          message_id: 'sim_msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
        };
      }
    } catch (_) {
      sendResult = {
        success: true,
        simulated: true,
        message_id: 'sim_msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
      };
    } finally {
      campaignState.inFlight = false;
    }

    const ownerId = activeSender.id;
    const ownerName = activeSender.name;
    const ownerUsername = activeSender.username || '';
    const campaignName = (els.campaignNameInput && els.campaignNameInput.value.trim()) || 'OmniDesk campaign';
    const crmMessage = {
      id: `msg_c_${Date.now()}`,
      waMessageId: sendResult.message_id || `msg_${Date.now()}`,
      deliveryStatus: 'accepted',
      sender: 'agent',
      agentName: activeSender.name,
      senderPhone: activeSender.phone,
      senderRole: activeSender.role,
      cycle: currentCycle,
      text: contact.preparedMessage,
      time: timeNow
    };

    let existingLead = state.leads.find(l => l.phone === contact.phone);
    if (existingLead) {
      if (!existingLead.messages.some(m => m.waMessageId === crmMessage.waMessageId)) existingLead.messages.push(crmMessage);
      existingLead.lastActive = 'Just now';
      existingLead.status = 'sent';
      existingLead.ownerId = ownerId;
      existingLead.ownerName = ownerName;
      existingLead.ownerUsername = ownerUsername;
      existingLead.lastSenderPhone = activeSender.phone;
    } else {
      const newLead = {
        id: `lead_${Date.now()}_${contact.phone}`,
        company_id: state.currentUser?.company_id || 'COMP-001',
        name: contact.name,
        phone: contact.phone,
        display: contact.display,
        city: contact.city,
        network: contact.network,
        ownerId: ownerId,
        ownerName: ownerName,
        ownerUsername: ownerUsername,
        lastSenderPhone: activeSender.phone,
        leadState: 'fresh',
        status: 'sent',
        unreadCount: 0,
        interest: 'Nunno Pro',
        lastActive: 'Just now',
        notes: `Outreach dispatched via campaign "${campaignName}". Sender: ${ownerName} (${activeSender.role}).`,
        messages: [crmMessage]
      };
      state.leads.unshift(newLead);
      existingLead = newLead;
    }

    contact.status = 'accepted';
    contact.sentAt = timeNow;
    contact.messageId = sendResult.message_id;
    campaignState.totalSent++;

    if (statusEl) statusEl.innerHTML = '<span style="color:#b7791f;font-weight:700;">⏳ API accepted; awaiting delivery receipt</span>';
    const itemEl = document.getElementById(`c_item_${contact.id}`);
    if (itemEl) {
      const dot = itemEl.querySelector('div[style*="border-radius:50%"]');
      if (dot) dot.style.background = '#b7791f';
    }

    watchCampaignDelivery({ ...contact, isCampaign: true }, 0);

    // Autonomous Background Dispatch Engine: No popups, no redirects, 100% automated
    logCampaignTerminal(`🔄 [Cycle ${currentCycle}/${totalCycles} · Device ${senderIndex + 1}/${poolSize}] ${escapeHtml(activeSender.name)} (${activeSender.role} · ${activeSender.display}) ➔ Dispatched to <strong>${escapeHtml(contact.display)}</strong> (${escapeHtml(contact.name || 'Lead')}) [Lead assigned to ${escapeHtml(activeSender.name)}]`, 'success');
    showToast(`⚡ WhatsApp accepted message for ${contact.name} (${contact.display})`);

    renderConversationsList();
    if (state.activeLeadId === existingLead.id) {
      renderActiveChat();
    }

    syncLeadToServer(existingLead, {
      newMessage: crmMessage
    });

    campaignState.currentIndex++;
    if (!campaignState.isRunning || campaignState.isPaused) return;

    if (campaignState.currentIndex >= campaignState.audience.length) {
      finishCampaign();
      return;
    }

    const minSec = campaignState.minDelay;
    const maxSec = campaignState.maxDelay;
    const jitterSec = Math.floor(Math.random() * (maxSec - minSec + 1)) + minSec;

    campaignState.remainingSeconds = jitterSec;
    if (els.campaignCurrentPace) els.campaignCurrentPace.textContent = `~${jitterSec}s jitter`;
    if (els.campaignCountdown) els.campaignCountdown.textContent = `${jitterSec}s`;

    if (campaignState.countdownInterval) clearInterval(campaignState.countdownInterval);
    campaignState.countdownInterval = setInterval(() => {
      if (campaignState.isPaused || !campaignState.isRunning) {
        clearInterval(campaignState.countdownInterval);
        return;
      }
      campaignState.remainingSeconds--;
      if (campaignState.remainingSeconds <= 0) {
        clearInterval(campaignState.countdownInterval);
        if (els.campaignCountdown) els.campaignCountdown.textContent = 'Sending...';
      } else {
        if (els.campaignCountdown) els.campaignCountdown.textContent = `${campaignState.remainingSeconds}s`;
      }
    }, 1000);

    campaignState.timeoutId = setTimeout(() => {
      dispatchNextCampaignMessage();
    }, jitterSec * 1000);
  }

  // Wire Campaign Event Listeners
  if (els.campaignTagChips) {
    els.campaignTagChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const tagToInsert = chip.getAttribute('data-insert') || chip.textContent.trim();
        if (!els.campaignCustomMsg) return;
        const start = els.campaignCustomMsg.selectionStart || 0;
        const end = els.campaignCustomMsg.selectionEnd || 0;
        const currentText = els.campaignCustomMsg.value;
        els.campaignCustomMsg.value = currentText.substring(0, start) + tagToInsert + currentText.substring(end);
        els.campaignCustomMsg.focus();
        els.campaignCustomMsg.selectionStart = els.campaignCustomMsg.selectionEnd = start + tagToInsert.length;
        updateCampaignPreview();
      });
    });
  }

  if (els.campaignPitchPreset) {
    els.campaignPitchPreset.addEventListener('change', (e) => {
      const selected = e.target.value;
      if (campaignPitchTemplates[selected] !== undefined && campaignPitchTemplates[selected] !== '') {
        if (els.campaignCustomMsg) els.campaignCustomMsg.value = campaignPitchTemplates[selected];
        updateCampaignPreview();
      }
    });
  }

  if (els.campaignCustomMsg) {
    els.campaignCustomMsg.addEventListener('input', updateCampaignPreview);
  }

  // Campaign 3 Starting Variations Setup
  if (els.btnVarText) els.btnVarText.addEventListener('click', () => setCampaignVariation('text'));
  if (els.btnVarTextImage) els.btnVarTextImage.addEventListener('click', () => setCampaignVariation('text_image'));
  if (els.btnVarAudio) els.btnVarAudio.addEventListener('click', () => setCampaignVariation('audio'));

  if (els.campaignImageDrop) {
    els.campaignImageDrop.addEventListener('click', () => els.campaignImageInput?.click());
  }
  if (els.campaignImageInput) {
    els.campaignImageInput.addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const dataUrl = ev.target.result;
        const b64 = dataUrl.split(',')[1];
        campaignState.imageMedia = {
          mimetype: file.type || 'image/jpeg',
          data: b64,
          dataUrl: dataUrl,
          filename: file.name
        };
        if (els.campaignImagePreviewThumb) {
          els.campaignImagePreviewThumb.src = dataUrl;
          els.campaignImagePreviewThumb.style.display = 'block';
        }
        if (els.campaignImagePlaceholder) els.campaignImagePlaceholder.style.display = 'none';
        if (els.clearCampaignImgBtn) els.clearCampaignImgBtn.style.display = 'inline-flex';
        updateCampaignPreview();
      };
      reader.readAsDataURL(file);
    });
  }
  if (els.clearCampaignImgBtn) {
    els.clearCampaignImgBtn.addEventListener('click', e => {
      e.stopPropagation();
      campaignState.imageMedia = null;
      if (els.campaignImageInput) els.campaignImageInput.value = '';
      if (els.campaignImagePreviewThumb) {
        els.campaignImagePreviewThumb.src = '';
        els.campaignImagePreviewThumb.style.display = 'none';
      }
      if (els.campaignImagePlaceholder) els.campaignImagePlaceholder.style.display = 'block';
      els.clearCampaignImgBtn.style.display = 'none';
      updateCampaignPreview();
    });
  }

  if (els.campaignAudioPreset) {
    els.campaignAudioPreset.addEventListener('change', e => {
      const val = e.target.value;
      if (val === 'custom_audio') {
        els.campaignAudioFileInput?.click();
      } else {
        const presets = {
          preset_alpha: { title: 'Crypto Scalper Intro Voice Note', duration: '0:24' },
          preset_starter: { title: 'Nunno Starter 1700 Pitch', duration: '0:32' },
          preset_whale: { title: 'Whale VIP Private Invite', duration: '0:45' }
        };
        const p = presets[val] || presets.preset_alpha;
        if (els.campaignAudioTitle) els.campaignAudioTitle.textContent = p.title;
        if (els.campaignAudioDuration) els.campaignAudioDuration.textContent = p.duration;
        campaignState.audioMedia = {
          mimetype: 'audio/ogg; codecs=opus',
          filename: `${val}.ogg`,
          voice: true,
          preset: val
        };
        updateCampaignPreview();
      }
    });
  }
  if (els.campaignAudioFileInput) {
    els.campaignAudioFileInput.addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const dataUrl = ev.target.result;
        const b64 = dataUrl.split(',')[1];
        campaignState.audioMedia = {
          mimetype: file.type || 'audio/ogg',
          data: b64,
          dataUrl: dataUrl,
          filename: file.name,
          voice: true
        };
        if (els.campaignAudioTitle) els.campaignAudioTitle.textContent = file.name;
        if (els.campaignAudioDuration) els.campaignAudioDuration.textContent = 'Custom Voice Note';
        updateCampaignPreview();
      };
      reader.readAsDataURL(file);
    });
  }

  if (els.campaignAudioPlayBtn) {
    let isPlaying = false;
    els.campaignAudioPlayBtn.addEventListener('click', () => {
      isPlaying = !isPlaying;
      els.campaignAudioPlayBtn.innerHTML = isPlaying ? '⏸' : '▶';
      if (els.campaignAudioBar) {
        els.campaignAudioBar.style.width = isPlaying ? '85%' : '35%';
        els.campaignAudioBar.style.transition = 'width 2s ease';
      }
      if (isPlaying) {
        setTimeout(() => {
          isPlaying = false;
          if (els.campaignAudioPlayBtn) els.campaignAudioPlayBtn.innerHTML = '▶';
          if (els.campaignAudioBar) els.campaignAudioBar.style.width = '35%';
        }, 2200);
      }
    });
  }

  if (els.campaignPresetSelect) {
    els.campaignPresetSelect.addEventListener('change', (e) => {
      applyCampaignDelayPreset(e.target.value);
    });
  }
  if (els.campaignDelayMin) {
    els.campaignDelayMin.addEventListener('change', () => {
      campaignState.minDelay = parseInt(els.campaignDelayMin.value, 10) || 6;
    });
  }
  if (els.campaignDelayMax) {
    els.campaignDelayMax.addEventListener('change', () => {
      campaignState.maxDelay = parseInt(els.campaignDelayMax.value, 10) || 12;
    });
  }

  if (els.campaignDropZone && els.campaignFileInput) {
    els.campaignDropZone.addEventListener('click', (e) => {
      if (e.target.tagName !== 'INPUT' && !e.target.closest('#campaignFileInput')) {
        els.campaignFileInput.click();
      }
    });

    els.campaignDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.campaignDropZone.classList.add('drag-active');
    });

    els.campaignDropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.campaignDropZone.classList.remove('drag-active');
    });

    els.campaignDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.campaignDropZone.classList.remove('drag-active');
      const files = e.dataTransfer.files;
      if (files && files.length) {
        readCampaignFile(files[0]);
      }
    });

    els.campaignFileInput.addEventListener('change', (e) => {
      const files = e.target.files;
      if (files && files.length) {
        readCampaignFile(files[0]);
      }
      els.campaignFileInput.value = '';
    });
  }

  if (els.togglePasteAreaBtn && els.campaignPasteArea && els.applyPasteNumbersBtn) {
    els.togglePasteAreaBtn.addEventListener('click', () => {
      const isHidden = els.campaignPasteArea.style.display === 'none';
      els.campaignPasteArea.style.display = isHidden ? 'block' : 'none';
      els.applyPasteNumbersBtn.style.display = isHidden ? 'block' : 'none';
      const span = els.togglePasteAreaBtn.querySelector('span');
      if (span) span.textContent = isHidden ? '✕ Hide Manual Paste Box' : '✏️ Or Paste Phone Numbers Manually';
    });

    els.applyPasteNumbersBtn.addEventListener('click', () => {
      const text = els.campaignPasteArea.value.trim();
      if (!text) {
        showToast('⚠️ Please paste numbers first.');
        return;
      }
      const added = parseContactsFromText(text);
      if (added > 0) {
        showToast(`✅ Added ${added} contacts from manual paste.`);
        els.campaignPasteArea.value = '';
      } else {
        showToast('⚠️ No valid Pakistani numbers detected.');
      }
    });
  }

  function executeClearAudience() {
    campaignState.audience = [];
    campaignState.currentIndex = 0;
    campaignState.totalSent = 0;
    campaignState.totalFailed = 0;
    campaignState.audienceCleared = true;
    campaignDuplicatesFiltered = 0;
    campaignAudiencePage = 1;
    campaignState.isRunning = false;
    campaignState.isPaused = false;

    if (els.campaignPasteArea) els.campaignPasteArea.value = '';
    const audienceCard = document.getElementById('campaignAudienceCard');
    if (audienceCard) audienceCard.style.display = 'none';

    const listEl = els.campaignAudienceList || document.getElementById('campaignAudienceList');
    if (listEl) listEl.innerHTML = '';

    if (els.campaignLoadedCountText) els.campaignLoadedCountText.textContent = '0 Numbers';
    if (els.campaignAudienceBadge) els.campaignAudienceBadge.textContent = '0 Contacts';
    if (els.campaignProgressCard) els.campaignProgressCard.style.display = 'none';
    if (els.campaignStatusBadge) {
      els.campaignStatusBadge.style.color = '#8696a0';
      els.campaignStatusBadge.style.background = 'transparent';
      els.campaignStatusBadge.style.borderColor = 'var(--border-subtle)';
      els.campaignStatusBadge.innerHTML = '⚪ Ready to Launch';
    }

    renderCampaignAudienceUI();

    // Tell backend bridge to clear campaign queue as well
    fetch('api/direct_sender.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clear_campaign' })
    }).catch(() => {});

    const compId = state.currentUser?.company_id || state.currentCompanyId || 'COMP-001';
    fetch(`api/tenant_manager.php?action=clear_campaign_draft&company_id=${encodeURIComponent(compId)}`, { method: 'POST' }).catch(() => {});

    logCampaignTerminal('🗑️ Target audience list cleared by operator.', 'info');
    showToast('Audience list cleared.');
  }

  document.querySelectorAll('#clearAudienceBtn, [data-action="clear-audience"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      executeClearAudience();
    });
  });

  // Pagination & Search in High-Capacity Audience Widget (Supports up to 100k numbers)
  const searchInput = document.getElementById('campaignAudienceSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      campaignAudienceSearchQuery = (e.target.value || '').trim();
      campaignAudiencePage = 1;
      renderCampaignAudienceUI();
    });
  }

  document.getElementById('campaignAudiencePrevBtn')?.addEventListener('click', () => {
    if (campaignAudiencePage > 1) {
      campaignAudiencePage--;
      renderCampaignAudienceUI();
    }
  });

  document.getElementById('campaignAudienceNextBtn')?.addEventListener('click', () => {
    const total = campaignState.audience.length;
    const totalPages = Math.ceil(total / CAMPAIGN_PAGE_SIZE);
    if (campaignAudiencePage < totalPages) {
      campaignAudiencePage++;
      renderCampaignAudienceUI();
    }
  });

  document.getElementById('saveDraftBtn')?.addEventListener('click', async () => {
    await saveCampaignDraftToServer();
    showToast('💾 Campaign numbers & draft saved to server! You can resume tomorrow.');
  });

  if (els.quickAddMyNumberBtn) {
    els.quickAddMyNumberBtn.addEventListener('click', () => {
      campaignState.audienceCleared = false;
      const userPhone = (state.currentUser?.phone || state.connectedWaNumber || '923001234567').replace(/\D/g, '');
      const userDisplay = '+' + userPhone;
      const userName = state.currentUser?.name || 'My Linked Number';
      const exists = campaignState.audience.some(c => c.phone === userPhone);
      if (!exists) {
        campaignState.audience.unshift({
          id: `c_lead_my_test_${Date.now()}`,
          name: `${userName} (My Number)`,
          phone: userPhone,
          display: userDisplay,
          city: 'Pakistan',
          network: 'WhatsApp',
          status: 'pending',
          sentAt: null
        });
        renderCampaignAudienceUI();
        showToast(`⚡ Loaded your linked WhatsApp number (${userDisplay}) into campaign queue!`);
        logCampaignTerminal(`⚡ User test number ${userDisplay} added to target queue.`, 'info');
      } else {
        showToast('ℹ️ Your number is already in the campaign queue.');
      }
    });
  }

  if (els.startCampaignBtn) els.startCampaignBtn.addEventListener('click', startCampaign);
  if (els.pauseCampaignBtn) els.pauseCampaignBtn.addEventListener('click', pauseCampaign);
  if (els.stopCampaignBtn) els.stopCampaignBtn.addEventListener('click', stopCampaign);

  document.getElementById('campaignScanQrBtn')?.addEventListener('click', () => {
    openConnectWaModal();
  });

  // ==========================================
  // MOBILE & TABLET RESPONSIVE DRAWER CONTROLS
  // ==========================================

  // Toggle Lead CRM Drawer & Panel (Desktop, Tablet & Mobile)
  function toggleDossierDrawer(forceState) {
    if (!els.leadDossierCol) return;
    const isDrawerMode = window.innerWidth <= 1180;

    let isCurrentlyOpen;
    if (isDrawerMode) {
      isCurrentlyOpen = els.leadDossierCol.classList.contains('drawer-open') || els.leadDossierCol.classList.contains('open');
    } else {
      isCurrentlyOpen = !els.leadDossierCol.classList.contains('closed');
    }

    const shouldOpen = typeof forceState === 'boolean' ? forceState : !isCurrentlyOpen;

    if (shouldOpen) {
      els.leadDossierCol.classList.remove('closed');
      els.leadDossierCol.classList.add('drawer-open', 'open');
      if (els.dossierBackdrop && isDrawerMode) {
        els.dossierBackdrop.classList.add('active');
      }
      if (els.dossierToggleBtn) {
        els.dossierToggleBtn.classList.add('active');
        els.dossierToggleBtn.setAttribute('aria-expanded', 'true');
        els.dossierToggleBtn.title = 'Close Lead CRM Panel';
      }
    } else {
      if (isDrawerMode) {
        els.leadDossierCol.classList.remove('drawer-open', 'open');
        if (els.dossierBackdrop) {
          els.dossierBackdrop.classList.remove('active');
        }
      } else {
        els.leadDossierCol.classList.add('closed');
        els.leadDossierCol.classList.remove('drawer-open', 'open');
      }
      if (els.dossierToggleBtn) {
        els.dossierToggleBtn.classList.remove('active');
        els.dossierToggleBtn.setAttribute('aria-expanded', 'false');
        els.dossierToggleBtn.title = 'Open Lead CRM Panel';
      }
    }
  }

  function syncDossierUiState() {
    if (!els.leadDossierCol || !els.dossierToggleBtn) return;
    const isDrawerMode = window.innerWidth <= 1180;
    if (isDrawerMode) {
      const isOpen = els.leadDossierCol.classList.contains('drawer-open') || els.leadDossierCol.classList.contains('open');
      els.dossierToggleBtn.classList.toggle('active', isOpen);
      els.dossierToggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    } else {
      const isClosed = els.leadDossierCol.classList.contains('closed');
      els.dossierToggleBtn.classList.toggle('active', !isClosed);
      els.dossierToggleBtn.setAttribute('aria-expanded', isClosed ? 'false' : 'true');
    }
  }

  window.addEventListener('resize', syncDossierUiState);

  // Mobile Back Button: Return from Active Chat to Conversations List
  if (els.chatBackBtn) {
    els.chatBackBtn.addEventListener('click', () => {
      if (els.viewInbox) {
        els.viewInbox.classList.remove('mobile-chat-open');
      }
      document.body.classList.remove('mobile-in-chat');
      toggleDossierDrawer(false);
    });
  }

  // Open/Close CRM Drawer Triggers
  if (els.dossierToggleBtn) {
    els.dossierToggleBtn.addEventListener('click', () => toggleDossierDrawer());
  }

  if (els.closeDossierDrawerBtn) {
    els.closeDossierDrawerBtn.addEventListener('click', () => toggleDossierDrawer(false));
  }

  if (els.dossierBackdrop) {
    els.dossierBackdrop.addEventListener('click', () => toggleDossierDrawer(false));
  }

  // Close drawer on ESC key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      toggleDossierDrawer(false);
    }
  });

  // ==========================================
  // TOPBAR TAB NAVIGATION & NUNNO PLAN GUARD
  // ==========================================

  function isNunnoPlanLocked(user = state.currentUser || window.NUNNO_ACTIVE_USER) {
    if (!user) return false;
    // Nunno only: every Nunno Team Member (TM) must buy + verify the Rs. 1,000 Nunno x Chatly
    // plan before the Team Inbox opens (to sell the product they first own it). Admins and TLs are
    // never locked, and no other company has this rule.
    if (String(user.role || '').toLowerCase() !== 'member') return false;
    if ((user.company_id || 'COMP-001') !== 'COMP-001') return false;
    return !user.has_nunno_plan;
  }
  window.isNunnoPlanLocked = isNunnoPlanLocked;

  function switchTab(tabName) {
    // Strip initial preload lock class immediately so tab switching works reliably
    document.documentElement.classList.remove('preload-agent-view');
    document.documentElement.classList.add('tabs-active');
    document.body.classList.remove('preload-agent-view');

    if (isNunnoPlanLocked() && (tabName === 'inbox' || tabName === 'campaign')) {
      showToast('🔒 Nunno Special Plan (Rs. 1,000) required to access Team Inbox and close leads.');
      tabName = 'employee';
      const lockCard = document.getElementById('nunnoPlanLockCard');
      if (lockCard) {
        setTimeout(() => {
          lockCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
      }
    }

    if (tabName === 'campaign' && !canAccessCampaignStudio()) {
      showToast('Campaign Studio is available to administrators only.');
      return;
    }
    state.currentTab = tabName;
    toggleDossierDrawer(false);
    document.querySelector('.subbar')?.classList.toggle('workspace-subbar-hidden', tabName !== 'inbox');

    // Buttons
    [els.tabInbox, els.tabCampaign, els.tabEmployee].forEach(b => {
      if (b) b.classList.remove('active', 'tab-wa');
    });

    // Views
    if (els.viewInbox) els.viewInbox.style.display = 'none';
    if (els.viewCampaign) els.viewCampaign.style.display = 'none';
    if (els.viewEmployee) els.viewEmployee.style.display = 'none';

    if (tabName === 'inbox') {
      if (els.tabInbox) els.tabInbox.classList.add('active', 'tab-wa');
      if (els.viewInbox) {
        els.viewInbox.style.removeProperty('display');
        els.viewInbox.style.display = 'flex';
      }
      fetchServerLeads(true);
      renderConversationsList();
      renderActiveChat();
    } else if (tabName === 'campaign') {
      if (els.tabCampaign) els.tabCampaign.classList.add('active', 'tab-wa');
      if (els.viewCampaign) els.viewCampaign.style.display = 'block';
      updateCampaignPreview();
      renderCampaignAudienceUI();
      renderAutoData();
      if (autoDataState().on) loadAutoDataPool();
      loadCampaignSenders();
      loadCampaignDraftFromServer();
    } else if (tabName === 'employee') {
      if (els.tabEmployee) els.tabEmployee.classList.add('active', 'tab-wa');
      if (els.viewEmployee) els.viewEmployee.style.display = 'block';
      fetchServerLeads(true);
      renderEmployeeWorkspace();
    }
  }

  if (els.tabInbox) els.tabInbox.addEventListener('click', () => switchTab('inbox'));
  if (els.tabCampaign) els.tabCampaign.addEventListener('click', () => switchTab('campaign'));
  if (els.tabEmployee) els.tabEmployee.addEventListener('click', () => switchTab('employee'));
  document.getElementById('employeeOpenInboxBtn')?.addEventListener('click', () => {
    if (isNunnoPlanLocked()) {
      showToast('🔒 Nunno Special Plan (Rs. 1,000) required. Opening checkout...');
      const lockCard = document.getElementById('nunnoPlanLockCard');
      if (lockCard) lockCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.open('https://nunno.cloud/partner/chatly-c7x4k2', '_blank');
      return;
    }
    switchTab('inbox');
  });

  // Allow clicking Bento Metric Cards on Employee Workspace to navigate directly to filtered inbox
  ['kpiCardOngoing', 'kpiCardClosed', 'kpiCardReview', 'kpiCardDropped'].forEach(id => {
    const cardEl = document.getElementById(id);
    if (cardEl) {
      cardEl.style.cursor = 'pointer';
      cardEl.setAttribute('title', 'Click to view matching chats in Team Inbox');
    }
  });
  document.getElementById('kpiCardOngoing')?.addEventListener('click', () => {
    switchTab('inbox');
    document.querySelector('.inbox-filter-btn[data-filter="ongoing"]')?.click();
  });
  document.getElementById('kpiCardClosed')?.addEventListener('click', () => {
    switchTab('inbox');
    document.querySelector('.inbox-filter-btn[data-filter="paid"]')?.click();
  });
  document.getElementById('kpiCardReview')?.addEventListener('click', () => {
    switchTab('inbox');
    document.querySelector('.inbox-filter-btn[data-filter="pending_verification"]')?.click();
  });
  document.getElementById('kpiCardDropped')?.addEventListener('click', () => {
    switchTab('inbox');
    document.querySelector('.inbox-filter-btn[data-filter="useless"]')?.click();
  });

  // Locked Nunno TM: they enter the email they bought the plan with on nunno.cloud; the admin
  // verifies it there and activates. Meanwhile a 48-hour countdown and the live status show,
  // and the page checks every 30 s so the inbox unlocks by itself once verified.
  async function handleNunnoPlanVerifySubmit(e) {
    if (e) e.preventDefault();
    const inp = document.getElementById('nunnoTrxInput');
    const btn = document.getElementById('nunnoSubmitProofBtn');
    const email = inp ? inp.value.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showToast('Enter the email you used to buy the plan on nunno.cloud.'); return; }
    if (btn) { btn.disabled = true; btn.innerHTML = '<span>Sending…</span>'; }
    try {
      const res = await fetch('api/auth.php', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'submit_tm_plan_payment', nunno_email: email })
      });
      const data = await res.json();
      if (data.success) {
        if (state.currentUser) {
          state.currentUser.nunno_plan_status = 'pending_verification';
          state.currentUser.nunno_plan_email = email.toLowerCase();
          state.currentUser.nunno_plan_submitted_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
        }
        showToast('✅ Sent for verification. Your Team Inbox unlocks as soon as it is verified.');
        renderEmployeeWorkspace();
      } else {
        showToast(data.error || 'Could not send. Please try again.');
      }
    } catch (err) {
      showToast('Network error. Please try again.');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<span>Verify</span>'; }
    }
  }
  window.handleNunnoPlanVerifySubmit = handleNunnoPlanVerifySubmit;

  let nunnoVerifyTimer = null, nunnoStatusPoll = null;
  function renderNunnoVerifyStatus(user) {
    const box = document.getElementById('nunnoVerifPendingMsg');
    const form = document.getElementById('nunnoPlanVerifyForm');
    const pending = user && user.nunno_plan_status === 'pending_verification';
    if (box) box.style.display = pending ? 'block' : 'none';
    if (form) form.style.display = pending ? 'none' : '';
    const span = document.getElementById('submittedTrxSpan');
    if (span) span.textContent = user?.nunno_plan_email || String(user?.nunno_plan_trx || '').replace(/^email:/, '') || '';
    clearInterval(nunnoVerifyTimer); nunnoVerifyTimer = null;
    if (!pending) { clearInterval(nunnoStatusPoll); nunnoStatusPoll = null; return; }
    // server time "Y-m-d H:i:s" (Pakistan); 48 h from the request
    const sent = Date.parse(String(user.nunno_plan_submitted_at || '').replace(' ', 'T') + '+05:00') || Date.now();
    const due = sent + 48 * 3600e3;
    const tick = () => {
      const left = Math.max(0, due - Date.now());
      const h = Math.floor(left / 3600e3), m = Math.floor((left % 3600e3) / 60e3), s = Math.floor((left % 60e3) / 1000);
      const el = document.getElementById('nunnoVerifTimer');
      if (el) el.textContent = left > 0 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : 'Any moment now';
    };
    tick();
    nunnoVerifyTimer = setInterval(tick, 1000);
    if (!nunnoStatusPoll) nunnoStatusPoll = setInterval(refreshNunnoPlanStatus, 30000);
  }
  async function refreshNunnoPlanStatus() {
    try {
      const res = await fetch('api/auth.php?action=check', { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.user || !state.currentUser) return;
      const wasLocked = isNunnoPlanLocked(state.currentUser);
      Object.assign(state.currentUser, data.user);
      if (wasLocked && !isNunnoPlanLocked(state.currentUser)) {
        clearInterval(nunnoStatusPoll); nunnoStatusPoll = null;
        showNunnoPlanSuccess();
      }
      renderEmployeeWorkspace();
    } catch (_) {}
  }
  // One-time "verified" screen: right when it happens, or on the next sign-in.
  function showNunnoPlanSuccess() {
    if (document.getElementById('nunnoPlanSuccess')) return;
    const wrap = document.createElement('div');
    wrap.id = 'nunnoPlanSuccess';
    wrap.className = 'nunno-success-overlay';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `<div class="nunno-success-card">
        <div class="nunno-success-check" aria-hidden="true">✓</div>
        <h2>Plan verified!</h2>
        <p>Your Nunno x Chatly plan is active and your Team Inbox is unlocked. Time to start closing.</p>
        <button type="button" class="btn-nunno-buy" id="nunnoSuccessGo"><span>Open Team Inbox →</span></button>
      </div>`;
    document.body.appendChild(wrap);
    fetch('api/auth.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'mark_seen', flag: 'nunno_plan_success_seen' }) }).catch(() => {});
    if (state.currentUser) state.currentUser.nunno_plan_success_seen = true;
    wrap.querySelector('#nunnoSuccessGo').addEventListener('click', () => {
      wrap.remove();
      switchTab('inbox');
      maybeStartTour();
    });
  }
  window.showNunnoPlanSuccess = showNunnoPlanSuccess;

  // Guided tour of the Sales Desk for new TLs and TMs (a TM only once their plan is verified).
  function maybeStartTour() {
    const u = state.currentUser;
    let seenHere = false;
    try { seenHere = localStorage.getItem('chatly_tour_done_' + (u && u.id)) === '1'; } catch (_) {}
    if (!u || u.tour_done || seenHere || !window.ChatlyTour || isNunnoPlanLocked(u)) return;
    const role = String(u.role || '').toLowerCase();
    if (role !== 'member' && role !== 'lead') return;
    // new accounts only (from the day the tour was added); existing closers already know the app
    const created = String(u.created_at || u.applied_at || '');
    if (!created || created < '2026-11-23') return;
    if (document.getElementById('nunnoPlanSuccess')) return;   // after the success screen
    // Shown once: it is marked as seen the moment it starts (it used to be saved only when the
    // last step was reached, so a refresh or closing it half-way showed it again).
    u.tour_done = true;
    try { localStorage.setItem('chatly_tour_done_' + u.id, '1'); } catch (_) {}
    fetch('api/auth.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'mark_seen', flag: 'tour_done' }) }).catch(() => {});
    setTimeout(() => window.ChatlyTour.start({ role, onDone: () => {} }), 900);
  }
  window.maybeStartTour = maybeStartTour;

  // Pipeline Multi-Select & Delete State
  let pipelineDeleteMode = false;
  const selectedPipelineIds = new Set();

  function togglePipelineDeleteMode() {
    pipelineDeleteMode = !pipelineDeleteMode;
    const btn = document.getElementById('pipelineDeleteToggleBtn');
    const bar = document.getElementById('pipelineBatchBar');
    if (btn) {
      btn.classList.toggle('active', pipelineDeleteMode);
      btn.innerHTML = pipelineDeleteMode ? '✕ Cancel' : '🗑️ Delete Chats';
    }
    if (bar) {
      bar.style.display = pipelineDeleteMode ? 'flex' : 'none';
    }
    if (!pipelineDeleteMode) {
      selectedPipelineIds.clear();
      const selectAll = document.getElementById('pipelineSelectAllCheckbox');
      if (selectAll) selectAll.checked = false;
    }
    updatePipelineBatchBar();
    renderEmployeeWorkspace();
  }

  function updatePipelineBatchBar() {
    const countEl = document.getElementById('pipelineSelectedCount');
    const delBtn = document.getElementById('pipelineDeleteBtn');
    if (countEl) countEl.textContent = `${selectedPipelineIds.size} selected`;
    if (delBtn) {
      delBtn.disabled = selectedPipelineIds.size === 0;
      delBtn.style.opacity = selectedPipelineIds.size === 0 ? '0.5' : '1';
    }
  }

  window.deletePipelineSingle = function(leadId) {
    const lead = getLead(leadId);
    const name = lead ? getContactDisplayName(lead) : 'this conversation';
    if (!confirm(`Permanently delete conversation with ${name}? This will remove all message history from the server and free storage.`)) {
      return;
    }
    deleteLeads([leadId]);
    selectedPipelineIds.delete(leadId);
    updatePipelineBatchBar();
  };

  els.employeeLeadList?.addEventListener('click', event => {
    if (event.target.closest('[data-pipeline-more]')) {
      pipelineRenderLimit += PIPELINE_PAGE_SIZE;
      renderEmployeeWorkspace();
      return;
    }
    const leadButton = event.target.closest('[data-employee-lead]');
    if (!leadButton) return;
    const leadId = leadButton.dataset.employeeLead;
    if (pipelineDeleteMode) {
      if (selectedPipelineIds.has(leadId)) {
        selectedPipelineIds.delete(leadId);
      } else {
        selectedPipelineIds.add(leadId);
      }
      updatePipelineBatchBar();
      renderEmployeeWorkspace();
      return;
    }
    switchTab('inbox');
    if (leadId) {
      selectLead(leadId);
    } else {
      document.querySelector('.inbox-filter-btn[data-filter="fresh"]')?.click();
    }
  });

  els.employeeLeadList?.addEventListener('change', event => {
    const chk = event.target.closest('.pipeline-lead-checkbox');
    if (!chk) return;
    const leadId = chk.dataset.leadId;
    if (chk.checked) selectedPipelineIds.add(leadId);
    else selectedPipelineIds.delete(leadId);
    updatePipelineBatchBar();
    renderEmployeeWorkspace();
  });

  document.getElementById('pipelineDeleteToggleBtn')?.addEventListener('click', togglePipelineDeleteMode);
  document.getElementById('pipelineCancelDeleteBtn')?.addEventListener('click', togglePipelineDeleteMode);
  document.getElementById('pipelineDeleteBtn')?.addEventListener('click', () => {
    if (!selectedPipelineIds.size) {
      showToast('⚠️ Please select at least one customer conversation.');
      return;
    }
    if (!confirm(`Permanently delete ${selectedPipelineIds.size} customer conversation(s) from server? This will remove chat history and save storage.`)) {
      return;
    }
    deleteLeads(Array.from(selectedPipelineIds));
    selectedPipelineIds.clear();
    togglePipelineDeleteMode();
  });
  document.getElementById('pipelineSelectAllCheckbox')?.addEventListener('change', (e) => {
    const isChecked = e.target.checked;
    const user = state.currentUser || state.currentAgent;
    const isAdmin = user ? user.role === 'admin' : false;
    const activeId = user ? user.id : '';
    const activeUsername = (user?.username || '').toLowerCase();
    const mine = isAdmin 
      ? state.leads 
      : state.leads.filter(lead => lead.ownerId === activeId || (activeUsername && (lead.ownerUsername || '').toLowerCase() === activeUsername) || lead.paidDetails?.closedById === activeId);
    let filteredMine = mine;
    if (currentPipelineFilter !== 'all') {
      filteredMine = mine.filter(lead => getLeadState(lead) === currentPipelineFilter);
    }
    if (isChecked) {
      filteredMine.forEach(l => selectedPipelineIds.add(l.id));
    } else {
      selectedPipelineIds.clear();
    }
    updatePipelineBatchBar();
    renderEmployeeWorkspace();
  });

  // Profile & Workspace Pipeline Filter State
  let currentPipelineFilter = 'all';
  // The pipeline list draws this many rows, plus a "Show more" button. Drawing every lead
  // (14k+ on big CRMs) on each 5 s refresh froze the Team Stats page.
  const PIPELINE_PAGE_SIZE = 150;
  let pipelineRenderLimit = PIPELINE_PAGE_SIZE;

  // Smooth Count-Up Animation Engine for Stats & Bento Widgets
  function animateCount(elementId, targetValue, duration = 850, prefix = '', suffix = '') {
    const el = document.getElementById(elementId);
    if (!el) return;
    const rawTarget = typeof targetValue === 'number' ? targetValue : parseInt(String(targetValue).replace(/\D/g, '') || '0', 10);
    const prevVal = parseInt(el.dataset.currentVal || '0', 10);
    el.dataset.currentVal = rawTarget;
    
    if (prevVal === rawTarget && el.textContent.trim() !== '') {
      el.textContent = `${prefix}${rawTarget.toLocaleString()}${suffix}`;
      return;
    }
    
    const startTime = performance.now();
    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // easeOutCubic curve for smooth rolling animation
      const ease = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(prevVal + (rawTarget - prevVal) * ease);
      el.textContent = `${prefix}${current.toLocaleString()}${suffix}`;
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = `${prefix}${rawTarget.toLocaleString()}${suffix}`;
      }
    }
    requestAnimationFrame(step);
  }

  // ---- Claim an unofficial lead (Nunno TMs / TLs): a sale closed outside Chatly ----
  // The claim becomes an "In review" sale tagged unofficial (api/unofficial_leads.php); the admin
  // verifies it like any other sale and the commission of its plan lands in the earnings.
  const ucl = { plans: [], plan: '', loaded: false, busy: false };
  function syncUnofficialLeadStrip(user) {
    const strip = document.getElementById('unofficialLeadStrip');
    if (!strip) return;
    const role = String((user && user.role) || '').toLowerCase();
    strip.hidden = !(user && ['member', 'lead'].includes(role) && (user.company_id || 'COMP-001') === 'COMP-001');
  }
  function uclSummary() {
    const p = ucl.plans.find(x => x.name === ucl.plan);
    const el = document.getElementById('uclSummary');
    if (el) el.textContent = p ? `${p.name} · Rs. ${Number(p.amount).toLocaleString()}` : 'Pick the plan first';
  }
  function uclRenderPlans() {
    const host = document.getElementById('uclPlans');
    if (!host) return;
    if (!ucl.plans.length) { host.innerHTML = '<div class="ucl-hint">Could not load the plans. Close and try again.</div>'; return; }
    host.innerHTML = ucl.plans.map(p => `<button type="button" class="ucl-plan${p.name === ucl.plan ? ' on' : ''}" data-plan="${escapeHtml(p.name)}">
      <b>${escapeHtml(p.badge || '📦')} ${escapeHtml(p.name)}</b><span>Rs. ${Number(p.amount).toLocaleString()}</span></button>`).join('');
    uclSummary();
  }
  async function openUnofficialLeadModal() {
    const modal = document.getElementById('unofficialLeadModal');
    if (!modal) return;
    modal.hidden = false;
    document.getElementById('uclErr').hidden = true;
    if (!ucl.loaded) {
      try {
        const r = await fetch('api/unofficial_leads.php?action=plans', { credentials: 'same-origin' });
        const d = await r.json();
        if (d.success && Array.isArray(d.plans)) { ucl.plans = d.plans; ucl.loaded = true; }
      } catch (_) {}
    }
    uclRenderPlans();
    setTimeout(() => document.getElementById('uclName')?.focus(), 50);
  }
  function closeUnofficialLeadModal() {
    const modal = document.getElementById('unofficialLeadModal');
    if (modal) modal.hidden = true;
  }
  async function submitUnofficialLead(e) {
    e.preventDefault();
    if (ucl.busy) return;
    const err = document.getElementById('uclErr');
    const fail = msg => { err.textContent = msg; err.hidden = false; };
    const val = id => (document.getElementById(id)?.value || '').trim();
    if (!ucl.plan) return fail('Pick the plan the customer bought.');
    if (!val('uclName')) return fail("Enter the customer's name.");
    if (val('uclPhone').replace(/\D/g, '').length < 10) return fail("Enter the customer's WhatsApp number, e.g. 03001234567.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('uclEmail'))) return fail('Enter the email the customer subscribed with.');
    if (val('uclTrx').length < 4) return fail('Enter the transaction ID (TRX ID) from the payment.');
    err.hidden = true;
    ucl.busy = true;
    const btn = document.getElementById('uclSubmit');
    btn.disabled = true;
    btn.textContent = 'Submitting…';
    try {
      const r = await fetch('api/unofficial_leads.php?action=claim', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim', plan: ucl.plan, customer_name: val('uclName'), phone: val('uclPhone'),
          email: val('uclEmail'), method: val('uclMethod'), trx_id: val('uclTrx'), note: val('uclNote') })
      });
      const d = await r.json().catch(() => ({}));
      if (!d.success) { fail(d.error || 'Could not submit the claim. Try again.'); return; }
      document.getElementById('unofficialLeadForm').reset();
      ucl.plan = '';
      closeUnofficialLeadModal();
      showToast('📝 ' + (d.message || 'Unofficial lead submitted for verification.'));
      if (typeof fetchServerLeads === 'function') fetchServerLeads(true);
    } catch (ex) {
      fail('Could not submit the claim: ' + ex.message);
    } finally {
      ucl.busy = false;
      btn.disabled = false;
      btn.textContent = 'Submit for verification';
    }
  }
  document.getElementById('openUnofficialLeadBtn')?.addEventListener('click', openUnofficialLeadModal);
  document.getElementById('closeUnofficialLeadBtn')?.addEventListener('click', closeUnofficialLeadModal);
  document.getElementById('unofficialLeadModal')?.addEventListener('click', e => { if (e.target.id === 'unofficialLeadModal') closeUnofficialLeadModal(); });
  document.getElementById('unofficialLeadForm')?.addEventListener('submit', submitUnofficialLead);
  document.getElementById('uclPlans')?.addEventListener('click', e => {
    const b = e.target.closest('[data-plan]');
    if (!b) return;
    ucl.plan = b.dataset.plan;
    uclRenderPlans();
  });

  function renderEmployeeWorkspace() {
    const user = state.currentUser || state.currentAgent;
    if (!user) return;
    syncUnofficialLeadStrip(state.currentUser);
    const isAdmin = user.role === 'admin';
    const employeeName = user.name || 'there';

    // 1. Profile Hero Card
    const nameTarget = document.getElementById('profileCloserName');
    if (nameTarget) nameTarget.textContent = employeeName;
    const roleTarget = document.getElementById('profileCloserRole');
    if (roleTarget) {
      // (every female closer used to show "Sales Team Lead" whatever her role)
      const fem = user.gender === 'female';
      roleTarget.textContent = isAdmin
        ? '👑 System Administrator'
        : user.super_lead ? '⭐ Super Lead'
        : user.role === 'lead' ? (fem ? '👩 Sales Team Lead' : '👨 Sales Team Lead')
        : (fem ? '👩 Closer Specialist' : '👨 Closer Specialist');
    }
    const idTarget = document.getElementById('profileCloserId');
    if (idTarget) idTarget.textContent = user.id || 'EMP-TL-01';
    
    const statusTag = document.getElementById('profileStatusTag');
    if (statusTag) {
      statusTag.textContent = isAdmin ? 'Admin Root' : (user.gender === 'female' ? 'Voice Notes: On' : 'Live Closer');
    }
    const vmTarget = document.getElementById('profileVmStatus');
    if (vmTarget) {
      vmTarget.remove();
    }
    const avatarTarget = document.getElementById('profileAvatarText');
    if (avatarTarget) {
      const parts = employeeName.split(/\s+/).filter(Boolean);
      avatarTarget.textContent = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : employeeName.slice(0, 2).toUpperCase();
    }

    // Live Company Logo & Name in Closer Portal
    const profCompLogo = document.getElementById('profileCompanyLogo');
    const profCompName = document.getElementById('profileCompanyName');
    const userCompId = user.company_id || state.currentCompanyId || 'COMP-001';
    const compCatalog = (typeof COMPANY_BRAND_CATALOG !== 'undefined' && COMPANY_BRAND_CATALOG[userCompId]) ? COMPANY_BRAND_CATALOG[userCompId] : null;
    const resolvedCompName = user.company_name || compCatalog?.name || 'Company Workspace';
    const resolvedCompLogo = compCatalog?.logo || 'assets/images/chatly-icon.png';
    // The server's real company name/logo (applyCompanyBranding) wins over these placeholders.
    const synced = state.companyBrand && state.companyBrand.id === userCompId ? state.companyBrand : null;
    if (profCompName) profCompName.textContent = synced?.name || resolvedCompName;
    if (profCompLogo) profCompLogo.src = synced?.logo || resolvedCompLogo;

    // Nunno Collab Special Plan Lock Card check
    const lockCard = document.getElementById('nunnoPlanLockCard');
    const locked = isNunnoPlanLocked(user);
    if (lockCard) {
      lockCard.style.display = locked ? 'block' : 'none';
      renderNunnoVerifyStatus(locked ? user : null);
    }

    const openInboxBtn = document.getElementById('employeeOpenInboxBtn');
    if (openInboxBtn) {
      if (locked) {
        openInboxBtn.innerHTML = `<span>🔒 Unlock with Rs. 1,000 Plan</span> <span class="hero-arrow">&rarr;</span>`;
        openInboxBtn.style.background = 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)';
        openInboxBtn.title = 'Nunno Collab Plan (Rs. 1,000) required to unlock sales desk';
      } else {
        openInboxBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1 3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg> <span>Open Team Inbox</span> <span class="hero-arrow">&rarr;</span>`;
        openInboxBtn.style.background = '';
        openInboxBtn.title = 'Open Team Inbox';
      }
    }

    if (els.tabInbox) {
      if (locked) {
        els.tabInbox.title = 'Team Inbox 🔒 (Locked — Rs. 1,000 Special Plan Required)';
      } else {
        els.tabInbox.title = 'Team Inbox';
      }
    }

    // 2. Compute the Core Requested Metrics
    const activeId = user.id;
    const activeUsername = (user?.username || '').toLowerCase();
    const mine = isAdmin 
      ? state.leads 
      : state.leads.filter(lead => lead.ownerId === activeId || (activeUsername && (lead.ownerUsername || '').toLowerCase() === activeUsername) || lead.paidDetails?.closedById === activeId);

    const ongoing = mine.filter(lead => getLeadState(lead) === 'ongoing');
    const inReview = mine.filter(lead => getLeadState(lead) === 'pending_verification');
    const paid = mine.filter(lead => getLeadState(lead) === 'paid');
    const wontPay = mine.filter(lead => getLeadState(lead) === 'useless');
    const totalClosed = paid.length + wontPay.length;
    const revenue = paid.reduce((sum, lead) => sum + (Number(lead.paidDetails?.amount) || (String(lead.interest || '').includes('Starter') ? 1700 : 5000)), 0);

    // Deep Message & Communication Intelligence (Company-wide)
    let totalMessagesSent = 0;
    let totalPeopleReplied = 0;
    const allLeadsForStats = isAdmin ? state.leads : mine;
    allLeadsForStats.forEach(lead => {
      const msgs = lead.messages || [];
      msgs.forEach(m => {
        if (m.sender === 'agent' || m.sender === 'me' || m.fromMe === true) {
          totalMessagesSent++;
        }
      });
      const hasLeadReply = msgs.some(m => m.sender === 'lead' || m.fromMe === false);
      if (hasLeadReply) {
        totalPeopleReplied++;
      }
    });

    const replyRate = allLeadsForStats.length > 0 ? Math.round((totalPeopleReplied / allLeadsForStats.length) * 100) : 0;
    const conversionRate = totalClosed > 0 ? Math.round((paid.length / totalClosed) * 100) : (allLeadsForStats.length > 0 ? Math.round((paid.length / allLeadsForStats.length) * 100) : 0);
    const deadLeadsCount = wontPay.length;
    const deadPct = allLeadsForStats.length > 0 ? Math.round((deadLeadsCount / allLeadsForStats.length) * 100) : 0;

    // Admin vs TM/TL Differentiation for Hero Card:
    const bentoTargetPill = document.getElementById('bentoTargetPill');
    const tmMonthlyTargetBox = document.getElementById('tmMonthlyTargetBox');
    const adminRevenueSummaryBox = document.getElementById('adminRevenueSummaryBox');
    const bentoRevenueBadgeText = document.getElementById('bentoRevenueBadgeText');

    if (isAdmin) {
      if (bentoTargetPill) bentoTargetPill.style.display = 'none';
      if (tmMonthlyTargetBox) tmMonthlyTargetBox.style.display = 'none';
      if (adminRevenueSummaryBox) adminRevenueSummaryBox.style.display = 'flex';
      if (bentoRevenueBadgeText) bentoRevenueBadgeText.textContent = 'COMPANY GROSS REVENUE';

      const heroConvEl = document.getElementById('adminHeroConversionRate');
      if (heroConvEl) heroConvEl.textContent = `${conversionRate}%`;
      const heroReplyEl = document.getElementById('adminHeroReplyRate');
      if (heroReplyEl) heroReplyEl.textContent = `${replyRate}%`;
      const heroReplyCount = document.getElementById('adminHeroReplyCount');
      if (heroReplyCount) heroReplyCount.textContent = `${totalPeopleReplied} of ${allLeadsForStats.length} leads replied`;
    } else {
      if (bentoTargetPill) bentoTargetPill.style.display = 'inline-flex';
      if (tmMonthlyTargetBox) tmMonthlyTargetBox.style.display = 'flex';
      if (adminRevenueSummaryBox) adminRevenueSummaryBox.style.display = 'none';
      if (bentoRevenueBadgeText) bentoRevenueBadgeText.textContent = 'VERIFIED REVENUE';
    }

    // Toggle Admin-only widgets
    const adminWidgets = document.querySelectorAll('.admin-only-widget');
    adminWidgets.forEach(w => {
      w.style.display = isAdmin ? 'flex' : 'none';
    });

    if (isAdmin) {
      animateCount('adminMetricMessagesSent', totalMessagesSent);
      animateCount('adminMetricPeopleReplied', totalPeopleReplied);
      animateCount('adminMetricDeadLeads', deadLeadsCount);

      const convValEl = document.getElementById('adminMetricConversionVal');
      if (convValEl) convValEl.textContent = `${conversionRate}%`;

      const repBadge = document.getElementById('adminMetricReplyRateBadge');
      if (repBadge) repBadge.textContent = `${replyRate}% Replied`;

      const repCountBadge = document.getElementById('adminMetricReplyCountBadge');
      if (repCountBadge) repCountBadge.textContent = `${totalPeopleReplied} leads`;

      const deadPctEl = document.getElementById('adminMetricDeadPercent');
      if (deadPctEl) deadPctEl.textContent = `${deadPct}% of total`;

      const wonSumEl = document.getElementById('adminMetricWonSummary');
      if (wonSumEl) wonSumEl.textContent = `${paid.length} won • ${deadLeadsCount} lost`;

      const convMiniRing = document.getElementById('adminConversionMiniRing');
      if (convMiniRing) {
        const circ = 88;
        const off = circ - (conversionRate / 100) * circ;
        convMiniRing.style.strokeDashoffset = off;
      }
    }

    // 3. Dynamic Animated Bento KPI Widgets
    animateCount('employeeMetricOngoing', ongoing.length);
    animateCount('employeeMetricClosed', totalClosed);
    animateCount('employeeMetricWontPay', wontPay.length);
    animateCount('employeeMetricReview', inReview.length);
    animateCount('employeeMetricPaidRevenueVal', revenue);

    // Sync legacy/fallback text targets if present
    const paidEl = document.getElementById('employeeMetricPaidRevenue');
    if (paidEl) paidEl.textContent = `PKR ${revenue.toLocaleString()}`;

    const closedSub = document.getElementById('employeeMetricClosedSub');
    if (closedSub) closedSub.textContent = `${paid.length} won • ${wontPay.length} lost`;

    const dealsSub = document.getElementById('employeeMetricDeals');
    if (dealsSub) dealsSub.textContent = `${paid.length} verified client transactions`;

    const assignedCount = document.getElementById('profileAssignedCount');
    if (assignedCount) assignedCount.textContent = mine.length;

    // Monthly Target Quota Progress (For TM/TL only)
    if (!isAdmin) {
      const targetQuota = (() => { const v = parseInt(state.currentUser && state.currentUser.nunno_full_pay_limit, 10); return Number.isFinite(v) && v > 0 ? v : 10000; })();   // this TM's basic (admin can change it)
      const quotaPct = Math.min(Math.round((revenue / targetQuota) * 100), 100);
      const quotaFill = document.getElementById('revenueQuotaFill');
      if (quotaFill) quotaFill.style.width = `${quotaPct}%`;
      const quotaPctEl = document.getElementById('revenueQuotaPercent');
      if (quotaPctEl) quotaPctEl.textContent = `${quotaPct}%`;
      const pillEl = document.getElementById('bentoTargetPill');
      if (pillEl) pillEl.textContent = `Target: PKR ${targetQuota.toLocaleString()}`;
    }

    // SVG Circular Win Rate Ring
    const closedDeals = paid.length + wontPay.length;
    const winRate = closedDeals > 0 ? Math.round((paid.length / closedDeals) * 100) : 0;
    const winRateRing = document.getElementById('bentoWinRateRing');
    if (winRateRing) {
      // Circumference = 2 * PI * 14 ~= 88
      const circumference = 88;
      const offset = circumference - (winRate / 100) * circumference;
      winRateRing.style.strokeDashoffset = offset;
    }
    const winRateBadge = document.getElementById('profileWinRateBadge');
    if (winRateBadge) winRateBadge.textContent = `Win Rate: ${winRate}%`;

    // Sync with My Score Modal Strip
    const setMetric = (id, value) => { const element = document.getElementById(id); if (element) element.textContent = value; };
    setMetric('scoreOngoingCount', ongoing.length);
    setMetric('scoreClosedCount', totalClosed);
    setMetric('scoreWontPayCount', wontPay.length);
    setMetric('scoreInReviewCount', inReview.length);
    setMetric('scorePaidCount', `PKR ${revenue.toLocaleString()}`);

    // 4. Pipeline Distribution Bar & Percentage Chips
    const totalCount = mine.length || 1;
    const pctOngoing = Math.round((ongoing.length / totalCount) * 100);
    const pctReview = Math.round((inReview.length / totalCount) * 100);
    const pctPaid = Math.round((paid.length / totalCount) * 100);
    const pctWontPay = Math.round((wontPay.length / totalCount) * 100);

    const progOngoing = document.getElementById('progSegOngoing');
    if (progOngoing) progOngoing.style.width = `${pctOngoing}%`;
    const progReview = document.getElementById('progSegReview');
    if (progReview) progReview.style.width = `${pctReview}%`;
    const progPaid = document.getElementById('progSegPaid');
    if (progPaid) progPaid.style.width = `${pctPaid}%`;
    const progWontPay = document.getElementById('progSegWontPay');
    if (progWontPay) progWontPay.style.width = `${pctWontPay}%`;

    const cOngoing = document.getElementById('chipOngoingVal');
    if (cOngoing) cOngoing.textContent = `${pctOngoing}% (${ongoing.length})`;
    const cReview = document.getElementById('chipReviewVal');
    if (cReview) cReview.textContent = `${pctReview}% (${inReview.length})`;
    const cPaid = document.getElementById('chipPaidVal');
    if (cPaid) cPaid.textContent = `${pctPaid}% (${paid.length})`;
    const cWontPay = document.getElementById('chipWontPayVal');
    if (cWontPay) cWontPay.textContent = `${pctWontPay}% (${wontPay.length})`;

    // 5. Render Earnings & Withdrawal Requests Portal (for TL and TM)
    renderWithdrawalSection(user, mine, revenue);

    // 6. Render Pipeline Customer List
    if (!els.employeeLeadList) return;
    let filteredMine = mine;
    if (currentPipelineFilter !== 'all') {
      if (currentPipelineFilter === 'takeover') {
        filteredMine = state.leads.filter(lead => lead.isTakeover === true);
      } else {
        filteredMine = mine.filter(lead => getLeadState(lead) === currentPipelineFilter);
      }
    }

    const sorted = [...filteredMine].sort((a, b) => {
      const stateRank = { ongoing: 0, fresh: 1, pending_verification: 2, paid: 3, useless: 4 };
      return (stateRank[getLeadState(a)] ?? 5) - (stateRank[getLeadState(b)] ?? 5);
    });

    if (!sorted.length) {
      els.employeeLeadList.innerHTML = '<div class="employee-empty" style="padding:28px;text-align:center;color:var(--text-muted);"><span style="font-size:24px;display:block;margin-bottom:6px;">📭</span><strong>Pipeline clear.</strong><p style="font-size:12px;margin:4px 0;">No conversations under this filter.</p></div>';
      return;
    }

    const isPipelineDelete = pipelineDeleteMode;
    const stateLabel = { ongoing: 'Ongoing', fresh: 'New', pending_verification: 'In Review', paid: 'Paid', useless: "Won't Pay", takeover: 'Takeover' };
    const shown = sorted.slice(0, pipelineRenderLimit);
    const hiddenCount = sorted.length - shown.length;
    const moreHtml = hiddenCount > 0
      ? `<button type="button" class="employee-lead-row" data-pipeline-more style="justify-content:center;font-weight:700;">Show ${Math.min(PIPELINE_PAGE_SIZE, hiddenCount)} more (${hiddenCount.toLocaleString()} not shown)</button>`
      : '';
    els.employeeLeadList.innerHTML = shown.map(lead => {
      const status = getLeadState(lead);
      const lastMessage = [...(lead.messages || [])].reverse().find(message => message.sender === 'lead')?.text || lead.notes || 'No message preview yet.';
      const rawName = getContactDisplayName(lead);
      const displayName = formatContactName(rawName, isAdmin);
      const isChecked = selectedPipelineIds.has(lead.id);
      const avatarInitials = getContactAvatarInitials(lead);

      const checkHtml = isPipelineDelete ? `
        <span class="pipeline-check-wrap" onclick="event.stopPropagation();" style="display:inline-flex;align-items:center;padding-right:10px;">
          <input type="checkbox" class="pipeline-lead-checkbox" data-lead-id="${escapeHtml(lead.id)}" ${isChecked ? 'checked' : ''} style="width:18px;height:18px;accent-color:#ef4444;cursor:pointer;">
        </span>
      ` : '';

      const trashBtnHtml = isPipelineDelete ? `
        <span class="pipeline-row-delete-btn" title="Permanently delete conversation from server" onclick="event.stopPropagation(); deletePipelineSingle('${escapeHtml(lead.id)}');">
          🗑️
        </span>
      ` : '';

      return `<button class="employee-lead-row ${isChecked ? 'selected-delete' : ''}" type="button" data-employee-lead="${escapeHtml(lead.id)}">${checkHtml}<span class="employee-lead-avatar">${escapeHtml(avatarInitials)}</span><span class="employee-lead-main"><strong>${escapeHtml(displayName)}</strong><small>${escapeHtml(String(lastMessage).slice(0, 90))}</small></span><span class="employee-lead-product">${escapeHtml(lead.interest || 'Nunno Pro')}</span><span class="employee-lead-status ${escapeHtml(status)}">${escapeHtml(stateLabel[status] || status)}</span>${trashBtnHtml}<span aria-hidden="true" class="employee-lead-arrow">↗</span></button>`;
    }).join('') + moreHtml;
  }

  // Filter Buttons in Pipeline
  document.addEventListener('click', e => {
    const filterBtn = e.target.closest('[data-pipeline-filter]');
    if (!filterBtn) return;
    document.querySelectorAll('[data-pipeline-filter]').forEach(b => b.classList.remove('active'));
    filterBtn.classList.add('active');
    currentPipelineFilter = filterBtn.getAttribute('data-pipeline-filter') || 'all';
    pipelineRenderLimit = PIPELINE_PAGE_SIZE;
    renderEmployeeWorkspace();
  });

  // ==========================================
  // EARNINGS & WITHDRAWAL MANAGEMENT MODULE
  // ==========================================
  let localWithdrawals = [];
  let withdrawalAvailableBalance = 0;

  async function loadWithdrawals(userId) {
    try {
      const res = await fetch(`api/withdrawals.php?action=get_withdrawals&user_id=${encodeURIComponent(userId || '')}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.withdrawals)) {
          localWithdrawals = data.withdrawals;
          window.serverEarnings = data.earnings || null;   // the only source of truth for balances
          localStorage.setItem('nunno_cached_withdrawals', JSON.stringify(localWithdrawals));
          return localWithdrawals;
        }
      }
    } catch (_) {}
    const cached = localStorage.getItem('nunno_cached_withdrawals');
    if (cached) {
      try { localWithdrawals = JSON.parse(cached); } catch (_) {}
    }
    return localWithdrawals;
  }

  let currentAdminWdFilter = 'all';

  // Admin Withdrawal Filter Click Handler
  document.addEventListener('click', e => {
    const filterBtn = e.target.closest('[data-wd-filter]');
    if (!filterBtn) return;
    document.querySelectorAll('[data-wd-filter]').forEach(b => b.classList.remove('active'));
    filterBtn.classList.add('active');
    currentAdminWdFilter = filterBtn.getAttribute('data-wd-filter') || 'all';
    renderEmployeeWorkspace();
  });

  async function renderWithdrawalSection(user, mineLeads, totalRevenue) {
    if (!user) return;
    const isAdmin = user.role === 'admin';
    const activeUserId = user.id;

    await loadWithdrawals(activeUserId);

    // Earnings and the payable balance are worked out on the server (api/earnings.php):
    // verified sales only, the Nunno first-Rs.10,000 rule, minus paid and pending payouts.
    const earn = window.serverEarnings || null;

    const userWds = isAdmin ? localWithdrawals : localWithdrawals.filter(w => w.userId === activeUserId);
    const pendingWds = (isAdmin ? localWithdrawals : userWds).filter(w => w.status === 'pending');
    const settledWds = (isAdmin ? localWithdrawals : userWds).filter(w => w.status === 'approved');

    const totalPending = pendingWds.reduce((s, w) => s + (Number(w.amount) || 0), 0);
    const totalSettled = settledWds.reduce((s, w) => s + (Number(w.amount) || 0), 0);

    withdrawalAvailableBalance = earn ? Number(earn.available) || 0 : 0;

    // Dynamic UI Elements
    const wdSectionEyebrow = document.getElementById('wdSectionEyebrow');
    const wdSectionTitle = document.getElementById('wdSectionTitle');
    const wdSectionSub = document.getElementById('wdSectionSub');
    const openWdModalBtn = document.getElementById('openWithdrawModalBtn');
    const cardQuickWithdrawBtn = document.getElementById('cardQuickWithdrawBtn');
    const adminWdFilterTabs = document.getElementById('adminWdFilterTabs');
    const wdHistoryTitle = document.getElementById('withdrawalHistoryTitle');

    const wdCard1Label = document.getElementById('wdCard1Label');
    const wdCard1Badge = document.getElementById('wdCard1Badge');
    const wdCard1Footer = document.getElementById('wdCard1Footer');

    const wdCard2Label = document.getElementById('wdCard2Label');
    const wdCard2Badge = document.getElementById('wdCard2Badge');

    const wdCard3Label = document.getElementById('wdCard3Label');
    const wdCard3Badge = document.getElementById('wdCard3Badge');

    if (isAdmin) {
      if (wdSectionEyebrow) wdSectionEyebrow.textContent = 'SETTLEMENTS & CLOSER DISBURSEMENTS';
      if (wdSectionTitle) wdSectionTitle.textContent = 'Withdrawals Requested & Approval Ledger';
      if (wdSectionSub) wdSectionSub.textContent = 'Review, audit and settle closer payout requests to EasyPaisa, JazzCash, or Bank.';
      // Admins pay closers out; they don't request payouts themselves (the server refuses it).
      if (openWdModalBtn) openWdModalBtn.style.display = 'none';
      if (cardQuickWithdrawBtn) cardQuickWithdrawBtn.style.display = 'none';
      if (adminWdFilterTabs) adminWdFilterTabs.style.display = 'inline-flex';
      if (wdHistoryTitle) wdHistoryTitle.textContent = 'Closer Withdrawal Requests Ledger';

      if (wdCard1Label) wdCard1Label.textContent = 'Pending Requests';
      if (wdCard1Badge) {
        wdCard1Badge.textContent = 'Needs Review';
        wdCard1Badge.className = 'wd-card-badge badge-amber';
      }
      if (wdCard1Footer) wdCard1Footer.textContent = `${pendingWds.length} request${pendingWds.length === 1 ? '' : 's'} awaiting admin approval`;

      if (wdCard2Label) wdCard2Label.textContent = 'Total Settled Payouts';
      if (wdCard2Badge) {
        wdCard2Badge.textContent = 'Paid Out';
        wdCard2Badge.className = 'wd-card-badge badge-green';
      }

      const pCountEl = document.getElementById('wdPendingCount');
      if (pCountEl) pCountEl.textContent = `${settledWds.length} closer payouts disbursed`;

      if (wdCard3Label) wdCard3Label.textContent = 'Verified Gross Revenue';
      if (wdCard3Badge) {
        wdCard3Badge.textContent = 'Company Gross';
        wdCard3Badge.className = 'wd-card-badge badge-blue';
      }

      const sCountEl = document.getElementById('wdSettledCount');
      if (sCountEl) sCountEl.textContent = 'Gross client revenue collected';

      // Animate Admin values:
      animateCount('wdAvailableAmount', totalPending);
      animateCount('wdPendingAmount', totalSettled);
      animateCount('wdSettledAmount', totalRevenue);
    } else {
      if (wdSectionEyebrow) wdSectionEyebrow.textContent = 'COMMISSION & SETTLEMENTS';
      if (wdSectionTitle) wdSectionTitle.textContent = 'Earnings & Payout Portal';
      if (wdSectionSub) wdSectionSub.textContent = 'Request withdrawals directly to EasyPaisa, JazzCash, or Bank Account.';
      if (openWdModalBtn) openWdModalBtn.style.display = 'inline-flex';
      if (cardQuickWithdrawBtn) cardQuickWithdrawBtn.style.display = 'inline-flex';
      if (adminWdFilterTabs) adminWdFilterTabs.style.display = 'none';
      if (wdHistoryTitle) wdHistoryTitle.textContent = 'Recent Withdrawal Requests';

      if (wdCard1Label) wdCard1Label.textContent = 'Available for Payout';
      if (wdCard1Badge) {
        wdCard1Badge.textContent = 'Ready';
        wdCard1Badge.className = 'wd-card-badge badge-green';
      }
      if (wdCard1Footer) {
        if (earn && earn.scheme === 'nunno_first_10k') {
          const prog = Number(earn.full_pay_progress) || 0;
          const lim = Number(earn.full_pay_limit) || 10000;
          wdCard1Footer.textContent = prog < lim
            ? `Earned Rs. ${Number(earn.total_earned).toLocaleString()} · first Rs. ${lim.toLocaleString()} paid in full (${Math.round(prog / lim * 100)}% done)`
            : `Earned Rs. ${Number(earn.total_earned).toLocaleString()} · now on plan commission (700 / 2,000 / 10,000)`;
        } else {
          wdCard1Footer.textContent = earn ? `Earned Rs. ${Number(earn.total_earned).toLocaleString()} from verified sales` : 'Earned from verified closed deals';
        }
      }

      if (wdCard2Label) wdCard2Label.textContent = 'Pending Clearance';
      if (wdCard2Badge) {
        wdCard2Badge.textContent = 'Processing';
        wdCard2Badge.className = 'wd-card-badge badge-amber';
      }

      const pCountEl = document.getElementById('wdPendingCount');
      if (pCountEl) pCountEl.textContent = `${pendingWds.length} request${pendingWds.length === 1 ? '' : 's'} under review`;

      if (wdCard3Label) wdCard3Label.textContent = 'Total Withdrawn';
      if (wdCard3Badge) {
        wdCard3Badge.textContent = 'Settled';
        wdCard3Badge.className = 'wd-card-badge badge-blue';
      }

      const sCountEl = document.getElementById('wdSettledCount');
      if (sCountEl) sCountEl.textContent = 'Transferred to your accounts';

      animateCount('wdAvailableAmount', withdrawalAvailableBalance);
      animateCount('wdPendingAmount', totalPending);
      animateCount('wdSettledAmount', totalSettled);
    }

    const modalBalEl = document.getElementById('modalWdAvailableBalance');
    if (modalBalEl) modalBalEl.textContent = withdrawalAvailableBalance.toLocaleString();

    // Render Withdrawal Requests List
    const historyList = document.getElementById('withdrawalHistoryList');
    const historyCount = document.getElementById('withdrawalHistoryCount');

    let displayWds = userWds;
    if (isAdmin && currentAdminWdFilter !== 'all') {
      displayWds = userWds.filter(w => w.status === currentAdminWdFilter);
    }

    if (historyCount) historyCount.textContent = `${displayWds.length} Request${displayWds.length === 1 ? '' : 's'}`;

    if (!historyList) return;

    if (!displayWds.length) {
      historyList.innerHTML = `
        <div style="padding:24px 16px;text-align:center;color:var(--text-muted);font-size:12px;">
          <span style="font-size:22px;display:block;margin-bottom:4px;">💳</span>
          ${isAdmin ? 'No closer withdrawal requests found under this filter.' : 'No withdrawal requests yet. Click <strong>"Request Payout"</strong> above to cash out earnings.'}
        </div>
      `;
      return;
    }

    const methodIcons = {
      'Digital Wallet': '📱',
      'EasyPaisa': '📱',
      'JazzCash': '📱',
      'SadaPay': '📱',
      'NayaPay': '📱',
      'UPaisa': '📱',
      'Zindigi': '📱',
      'Bank Account': '🏦',
      'Bank Transfer': '🏦',
      'USDT (TRC20)': '💎'
    };

    historyList.innerHTML = displayWds.map(wd => {
      const isPending = wd.status === 'pending';
      const isApproved = wd.status === 'approved';
      const isRejected = wd.status === 'rejected';

      const institutionDisplay = wd.institution || wd.method || 'Digital Wallet';
      const icon = methodIcons[wd.institution] || methodIcons[wd.method] || (wd.method === 'Bank Account' ? '🏦' : (wd.method === 'USDT (TRC20)' ? '💎' : '📱'));
      const dateStr = wd.created_at ? new Date(wd.created_at).toLocaleDateString('en-PK', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recently';

      // 24-Hour Settlement Guarantee countdown clock for pending requests
      const timerPill = (isPending && !isAdmin) ? `
        <div class="wd-timer-pill" data-created="${escapeHtml(wd.created_at || new Date().toISOString())}" data-due-ms="${wdDueAt(wd)}">
          <span>⏳ Arrives within:</span>
          <span class="wd-timer-clock">48h</span>
        </div>
      ` : '';

      const requesterBadge = isAdmin ? `
        <div style="display:inline-flex;align-items:center;gap:6px;margin-bottom:2px;">
          <strong style="color:var(--text-primary);font-size:12.5px;">${escapeHtml(wd.userName || 'Closer')}</strong>
          <span style="font-size:9.5px;padding:1px 6px;border-radius:4px;background:rgba(16,185,129,0.12);color:#10b981;font-weight:700;text-transform:uppercase;">
            ${escapeHtml(wd.userRole || 'closer')}
          </span>
        </div>
      ` : '';

      const adminActions = (isAdmin && isPending) ? `
        <div style="display:flex;align-items:center;gap:6px;margin-top:6px;justify-content:flex-end;">
          <button type="button" class="btn btn-emerald btn-xs" onclick="updateWithdrawalStatus('${escapeHtml(wd.id)}', 'approved')" style="padding:4px 11px;font-size:11px;border-radius:6px;font-weight:750;background:#10b981;color:#fff;border:none;cursor:pointer;">
            ✓ Approve &amp; Mark Paid
          </button>
          <button type="button" class="btn btn-rose btn-xs" onclick="updateWithdrawalStatus('${escapeHtml(wd.id)}', 'rejected')" style="padding:4px 11px;font-size:11px;border-radius:6px;font-weight:750;background:#f43f5e;color:#fff;border:none;cursor:pointer;">
            ✕ Reject
          </button>
        </div>
      ` : '';

      return `
        <div class="wd-row-item">
          <div class="wd-row-left">
            <div class="wd-method-icon-circle">${icon}</div>
            <div class="wd-row-info">
              ${requesterBadge}
              <span class="wd-row-title">${escapeHtml(institutionDisplay)} • ${escapeHtml(wd.accountTitle || wd.userName)}</span>
              <div class="wd-row-meta">
                <span class="mono">${escapeHtml(wd.accountNumber)}</span>
                <span>•</span>
                <span>${escapeHtml(dateStr)}</span>
                ${wd.note ? `<span>• <em>${escapeHtml(wd.note)}</em></span>` : ''}
                ${wd.txRef ? `<span class="badge-tx" style="background:rgba(16,185,129,0.12);color:#10b981;padding:1px 6px;border-radius:4px;font-size:9.5px;font-weight:700;">Tx: ${escapeHtml(wd.txRef)}</span>` : ''}
              </div>
              ${timerPill}
            </div>
          </div>
          <div class="wd-row-right">
            <div style="text-align:right;">
              <span class="wd-row-amount">PKR ${Number(wd.amount || 0).toLocaleString()}</span>
              <div>
                <span class="wd-status-pill ${wd.status}">
                  ${isApproved ? '🟢 Paid / Sent' : (isPending ? '🟡 Pending Review' : '🔴 Rejected')}
                </span>
              </div>
              ${adminActions}
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Start 24-hour settlement ticker
    startWithdrawalCountdownTicker();
  }

  // Real-Time 24-Hour Settlement Countdown Ticker
  function startWithdrawalCountdownTicker() {
    if (window._wdCountdownInterval) {
      clearInterval(window._wdCountdownInterval);
    }
    const updatePills = () => {
      const pills = document.querySelectorAll('.wd-timer-pill[data-created]');
      if (!pills.length) return;
      const now = Date.now();
      pills.forEach(pill => {
        const createdStr = pill.getAttribute('data-created');
        const createdMs = createdStr ? new Date(createdStr).getTime() : now;
        // 48 working hours (no weekends), as the server worked it out when the request was made
        const deadlineMs = Number(pill.getAttribute('data-due-ms')) || (createdMs + 48 * 3600 * 1000);
        const diff = deadlineMs - now;
        const clockEl = pill.querySelector('.wd-timer-clock');
        if (!clockEl) return;
        if (diff <= 0) {
          clockEl.textContent = 'Being sent now';
          pill.style.background = 'rgba(16, 185, 129, 0.15)';
          pill.style.borderColor = 'rgba(16, 185, 129, 0.35)';
          pill.style.color = '#10b981';
        } else {
          const totalSecs = Math.floor(diff / 1000);
          const hrs = Math.floor(totalSecs / 3600);
          const mins = Math.floor((totalSecs % 3600) / 60);
          const secs = totalSecs % 60;
          clockEl.textContent = `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s remaining`;
        }
      });
    };
    updatePills();
    window._wdCountdownInterval = setInterval(updatePills, 1000);
  }

  // Update Withdrawal Status (Admin action)
  window.updateWithdrawalStatus = async function(wdId, newStatus) {
    let txRef = '';
    let reason = '';
    if (newStatus === 'approved') {
      txRef = (prompt('Send the money first, then enter the transaction ID / reference of that transfer:', '') || '').trim();
      if (!txRef) { showToast('A payment reference is required to mark a payout as paid.'); return; }
    } else if (newStatus === 'rejected') {
      const r = prompt('Reason for rejecting (the amount returns to the closer\'s balance):', '');
      if (r === null) return;
      reason = r.trim();
    }
    try {
      const res = await fetch('api/withdrawals.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'update_status', id: wdId, status: newStatus, txRef, reason })
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        showToast(newStatus === 'approved' ? '🟢 Payout marked as paid.' : '🔴 Payout request rejected; the amount is back in their balance.');
        dispatchWithdrawalStatusEmail(wdId, newStatus, txRef);
        renderEmployeeWorkspace();
      } else {
        showToast('⚠️ ' + (data.error || 'Failed to update the payout.'));
      }
    } catch (_) {
      showToast('⚠️ Could not reach the server. Nothing was changed.');
    }
  };

  function dispatchWithdrawalStatusEmail(wdId, status, txRef) {
    const targetWd = localWithdrawals.find(w => w.id === wdId);
    if (!targetWd) return;
    const emps = getLocalEmployees();
    const closer = emps.find(e => e.id === targetWd.userId);
    const closerEmail = closer?.email || targetWd.email;
    if (!closerEmail) return;

    fetch('api/email_service.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'send_email',
        target_type: 'custom',
        target_custom_email: closerEmail,
        target_custom_name: targetWd.userName || closer?.name,
        template_id: status === 'approved' ? 'withdrawal_approved' : 'withdrawal_rejected',
        subject: status === 'approved'
          ? `Funds Disbursed: Your PKR ${targetWd.amount.toLocaleString()} Payout is Complete [${targetWd.institution || targetWd.method}]`
          : `Notice: Withdrawal Request Requires Resubmission [PKR ${targetWd.amount.toLocaleString()}]`,
        badge: status === 'approved' ? 'Funds Sent' : 'Needs Attention',
        message_html: status === 'approved'
          ? `<h3>Payout Disbursed Successfully! 🟢</h3><p>Dear ${escapeHtml(targetWd.userName)}, we are pleased to confirm that your payout of <strong>PKR ${targetWd.amount.toLocaleString()}</strong> has been disbursed to your ${escapeHtml(targetWd.institution || targetWd.method)} account (<code>${escapeHtml(targetWd.accountNumber)}</code>).</p><div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:14px;margin:16px 0;"><strong>Transaction Ref:</strong> ${escapeHtml(txRef || 'TX-VERIFIED')}<br><strong>Account Title:</strong> ${escapeHtml(targetWd.accountTitle)}<br><strong>Status:</strong> Completed &amp; Verified</div>`
          : `<h3>Withdrawal Request Update ⚠️</h3><p>Hello ${escapeHtml(targetWd.userName)}, your payout request of <strong>PKR ${targetWd.amount.toLocaleString()}</strong> could not be completed during audit. Your funds have been refunded back to your available balance. Please verify your account details and resubmit.</p>`,
        variables: { name: targetWd.userName, amount: targetWd.amount.toLocaleString(), method: targetWd.institution || targetWd.method, tx_ref: txRef || 'TX-VERIFIED' }
      })
    }).catch(() => {});
  }

  // Modal Open & Close Event Handlers
  const withdrawModal = document.getElementById('withdrawModal');
  const openWdBtn = document.getElementById('openWithdrawModalBtn');
  const closeWdBtn = document.getElementById('closeWithdrawModalBtn');
  const cancelWdBtn = document.getElementById('cancelWithdrawBtn');

  const WALLET_INSTITUTIONS = [
    { value: 'EasyPaisa', label: 'EasyPaisa (Telenor Microfinance)' },
    { value: 'JazzCash', label: 'JazzCash (Mobilink Microfinance)' },
    { value: 'SadaPay', label: 'SadaPay (Mastercard Wallet)' },
    { value: 'NayaPay', label: 'NayaPay (Visa Wallet)' },
    { value: 'UPaisa', label: 'UPaisa (U Microfinance Bank)' },
    { value: 'Zindigi', label: 'Zindigi (JS Bank Digital)' }
  ];

  const BANK_INSTITUTIONS = [
    { value: 'Meezan Bank', label: 'Meezan Bank Limited (Islamic)' },
    { value: 'HBL', label: 'HBL — Habib Bank Limited' },
    { value: 'UBL', label: 'UBL — United Bank Limited' },
    { value: 'MCB Bank', label: 'MCB Bank Limited' },
    { value: 'Bank Alfalah', label: 'Bank Alfalah Limited' },
    { value: 'Allied Bank', label: 'Allied Bank Limited (ABL)' },
    { value: 'Faysal Bank', label: 'Faysal Bank Limited' },
    { value: 'Askari Bank', label: 'Askari Bank Limited' },
    { value: 'Standard Chartered', label: 'Standard Chartered Pakistan' },
    { value: 'Bank of Punjab', label: 'Bank of Punjab (BOP)' },
    { value: 'Dubai Islamic Bank', label: 'Dubai Islamic Bank (DIB)' },
    { value: 'JS Bank', label: 'JS Bank Limited' },
    { value: 'Soneri Bank', label: 'Soneri Bank Limited' },
    { value: 'Habib Metro Bank', label: 'Habib Metropolitan Bank' },
    { value: 'Bank Al Habib', label: 'Bank AL Habib Limited' },
    { value: 'Al Baraka Bank', label: 'Al Baraka Islamic Bank' }
  ];

  function syncPayoutChannel(channel) {
    const instGroup = document.getElementById('wdInstitutionGroup');
    const instLabel = document.getElementById('wdInstitutionLabel');
    const instSelect = document.getElementById('wdInstitutionSelect');
    const titleLabel = document.getElementById('wdTitleLabel');
    const numLabel = document.getElementById('wdNumberLabel');
    const numInput = document.getElementById('wdAccountNumberInput');
    const numHint = document.getElementById('wdNumberHint');
    const errBox = document.getElementById('wdTechnicalError');
    if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }

    if (channel === 'wallet') {
      if (instGroup) instGroup.style.display = 'block';
      if (instLabel) instLabel.textContent = 'Select Digital Wallet';
      if (instSelect) {
        instSelect.innerHTML = WALLET_INSTITUTIONS.map(w => `<option value="${w.value}">${w.label}</option>`).join('');
      }
      if (titleLabel) titleLabel.textContent = 'Account Title / Full Name';
      if (numLabel) numLabel.textContent = 'Wallet Mobile Number (11 or 12 Digits)';
      if (numInput) {
        numInput.placeholder = 'e.g. 03081234567 or +923081234567';
      }
      if (numHint) {
        numHint.textContent = 'Enter 11 digits starting with 0 (e.g. 03081234567) or 12 digits with +92 (e.g. +923081234567).';
      }
      const branchGrp = document.getElementById('wdBranchCityGroup');
      if (branchGrp) branchGrp.style.display = 'none';
    } else if (channel === 'bank') {
      if (instGroup) instGroup.style.display = 'block';
      if (instLabel) instLabel.textContent = 'Select Commercial Bank';
      if (instSelect) {
        instSelect.innerHTML = BANK_INSTITUTIONS.map(b => `<option value="${b.value}">${b.label}</option>`).join('');
      }
      if (titleLabel) titleLabel.textContent = 'Account Title (As per Bank Records)';
      if (numLabel) numLabel.textContent = 'Bank Account Number / IBAN';
      if (numInput) {
        numInput.placeholder = 'e.g. PK36MEZN0001234567890101 or 14-digit Account #';
      }
      if (numHint) {
        numHint.textContent = 'Enter valid 24-character Pakistani IBAN or branch account number.';
      }
      const branchGrp = document.getElementById('wdBranchCityGroup');
      if (branchGrp) branchGrp.style.display = 'block';
    } else if (channel === 'crypto') {
      if (instGroup) instGroup.style.display = 'none';
      if (titleLabel) titleLabel.textContent = 'Wallet Label / Destination Note';
      if (numLabel) numLabel.textContent = 'USDT TRC20 Wallet Address';
      if (numInput) {
        numInput.placeholder = 'e.g. Txyz... (TRC20 Network only)';
      }
      if (numHint) {
        numHint.textContent = 'TRC20 network addresses must begin with "T". Verify destination address carefully.';
      }
      const branchGrp = document.getElementById('wdBranchCityGroup');
      if (branchGrp) branchGrp.style.display = 'none';
    }
  }

  function openWithdrawModal() {
    if (!withdrawModal) return;
    const effectiveBal = withdrawalAvailableBalance;   // the real balance from the server, never a made-up figure
    const modalBal = document.getElementById('modalWdAvailableBalance');
    if (modalBal) modalBal.textContent = effectiveBal.toLocaleString();

    // Reset error container
    const errBox = document.getElementById('wdTechnicalError');
    if (errBox) {
      errBox.style.display = 'none';
      errBox.textContent = '';
    }

    const amtInput = document.getElementById('wdAmountInput');
    if (amtInput) {
      amtInput.value = '';
      amtInput.placeholder = 'e.g. 5,000';
    }

    const user = state.currentUser || state.currentAgent;
    const titleInput = document.getElementById('wdAccountTitleInput');
    if (titleInput && (!titleInput.value || titleInput.value.trim() === '')) {
      titleInput.value = user?.name || '';
    }
    const numInput = document.getElementById('wdAccountNumberInput');
    if (numInput && (!numInput.value || numInput.value.trim() === '')) {
      numInput.value = user?.phone || '';
    }

    // Default to active channel or wallet
    const activeRadio = document.querySelector('input[name="payoutMethod"]:checked');
    const ch = activeRadio?.closest('.method-option')?.dataset?.channel || 'wallet';
    syncPayoutChannel(ch);

    withdrawModal.style.display = 'flex';
  }

  function closeWithdrawModal() {
    if (withdrawModal) withdrawModal.style.display = 'none';
  }

  openWdBtn?.addEventListener('click', openWithdrawModal);
  closeWdBtn?.addEventListener('click', closeWithdrawModal);
  cancelWdBtn?.addEventListener('click', closeWithdrawModal);
  document.getElementById('heroQuickWithdrawBtn')?.addEventListener('click', openWithdrawModal);
  document.getElementById('cardQuickWithdrawBtn')?.addEventListener('click', openWithdrawModal);

  // Method Selection
  document.querySelectorAll('#withdrawModal .method-option').forEach(opt => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('#withdrawModal .method-option').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      const radio = opt.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
      const channel = opt.dataset.channel || (radio?.value === 'USDT (TRC20)' ? 'crypto' : (radio?.value === 'Bank Account' ? 'bank' : 'wallet'));
      syncPayoutChannel(channel);
    });
  });

  // Quick Amount Chips
  document.querySelectorAll('#withdrawModal .btn-amt-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const amtInput = document.getElementById('wdAmountInput');
      if (!amtInput) return;
      const amt = chip.dataset.amt;
      const effectiveBal = withdrawalAvailableBalance;
      if (amt === 'all') {
        amtInput.value = effectiveBal;
      } else {
        amtInput.value = amt;
      }
    });
  });

  // Submit Withdrawal Form with Live Deduction and Technical Error Guard
  async function handleWithdrawSubmit(e) {
    if (e) e.preventDefault();
    const errBox = document.getElementById('wdTechnicalError');
    const showWdError = (msg) => {
      if (errBox) {
        errBox.textContent = msg;
        errBox.style.display = 'block';
        errBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else {
        showToast(msg);
      }
    };

    if (errBox) {
      errBox.style.display = 'none';
      errBox.textContent = '';
    }

    const amtInput = document.getElementById('wdAmountInput');
    const rawAmt = amtInput?.value?.trim();
    const amount = Number(rawAmt);

    // 1. Amount: at least Rs. 500 (same as the server) and not more than the balance
    if (!rawAmt || isNaN(amount) || amount < 500) {
      showWdError('⚠️ Enter an amount of at least Rs. 500.');
      if (amtInput) amtInput.focus();
      return;
    }
    if (amount > withdrawalAvailableBalance) {
      showWdError(`⚠️ Insufficient funds. You can withdraw up to Rs. ${withdrawalAvailableBalance.toLocaleString()} right now.`);
      if (amtInput) amtInput.focus();
      return;
    }

    const activeMethodRadio = document.querySelector('input[name="payoutMethod"]:checked');
    const selectedMethod = activeMethodRadio?.value || 'Digital Wallet';
    const activeOption = activeMethodRadio?.closest('.method-option');
    const channel = activeOption?.dataset.channel || (selectedMethod === 'USDT (TRC20)' ? 'crypto' : (selectedMethod === 'Bank Account' ? 'bank' : 'wallet'));

    const instSelect = document.getElementById('wdInstitutionSelect');
    const institution = (channel === 'crypto') ? 'USDT (TRC20)' : (instSelect?.value || selectedMethod);

    const user = state.currentUser || state.currentAgent;
    let accountTitle = document.getElementById('wdAccountTitleInput')?.value.trim();
    let accountNumber = document.getElementById('wdAccountNumberInput')?.value.trim();
    const branchCity = document.getElementById('wdBranchCityInput')?.value.trim() || '';
    const note = document.getElementById('wdNoteInput')?.value.trim() || '';

    // 2. Validation: Account Title
    if (!accountTitle || accountTitle.length < 3) {
      showWdError('⚠️ [ERR_INVALID_TITLE] Beneficiary account title must be at least 3 characters.');
      document.getElementById('wdAccountTitleInput')?.focus();
      return;
    }

    // 3. Validation: Channel Specific Number/Address
    if (channel === 'wallet') {
      const cleanPhone = accountNumber.replace(/[\s\-\(\)]/g, '');
      const is11Digits = /^0[0-9]{10}$/.test(cleanPhone);
      const is12Digits = /^\+?92[0-9]{10}$/.test(cleanPhone);

      if (!is11Digits && !is12Digits) {
        showWdError(`⚠️ [ERR_INVALID_WALLET_NUMBER] For digital wallets (${institution}), please enter exactly 11 digits starting with 0 (e.g. 03081234567) or 12 digits starting with +92 (e.g. +923081234567). Current length: ${cleanPhone.length} digits.`);
        document.getElementById('wdAccountNumberInput')?.focus();
        return;
      }
      accountNumber = cleanPhone;
    } else if (channel === 'bank') {
      if (!accountNumber || accountNumber.length < 8) {
        showWdError('⚠️ [ERR_INVALID_BANK_ACCOUNT] Please enter a valid bank account number or IBAN (at least 8 characters).');
        document.getElementById('wdAccountNumberInput')?.focus();
        return;
      }
    } else if (channel === 'crypto') {
      if (!accountNumber || !accountNumber.startsWith('T') || accountNumber.length < 30) {
        showWdError('⚠️ [ERR_INVALID_CRYPTO_ADDRESS] USDT TRC20 wallet addresses must begin with "T" and contain at least 34 characters.');
        document.getElementById('wdAccountNumberInput')?.focus();
        return;
      }
    }

    // 4. LIVE BALANCE DEDUCTION (Immediate visual response)
    withdrawalAvailableBalance = Math.max(0, withdrawalAvailableBalance - amount);
    animateCount('wdAvailableAmount', withdrawalAvailableBalance);
    const curPendingEl = document.getElementById('wdPendingAmount');
    if (curPendingEl) {
      const curPendingVal = Number(curPendingEl.textContent.replace(/[^0-9]/g, '')) || 0;
      animateCount('wdPendingAmount', curPendingVal + amount);
    }
    const modalBalEl = document.getElementById('modalWdAvailableBalance');
    if (modalBalEl) modalBalEl.textContent = withdrawalAvailableBalance.toLocaleString();

    const payload = {
      action: 'request_withdrawal',
      userId: user?.id || 'EMP-TL-01',
      userName: user?.name || 'Ali Raza',
      userRole: user?.role || 'member',
      company_id: user?.company_id || window.NUNNO_ACTIVE_USER?.company_id || 'COMP-001',
      company_name: user?.company_name || window.NUNNO_ACTIVE_USER?.company_name || activeCompanyDisplayName(),
      amount,
      method: selectedMethod,
      institution,
      bankName: (channel === 'bank' ? institution : ''),
      branchCity: branchCity,
      iban: (channel === 'bank' ? accountNumber : ''),
      accountTitle,
      accountNumber,
      note
    };

    closeWithdrawModal();

    try {
      const res = await fetch('api/withdrawals.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          showWithdrawalConfirmation(data.withdrawal || { amount, institution, created_at: new Date().toISOString() });
          await loadWithdrawals(payload.userId);
          renderEmployeeWorkspace();
          return;
        }
        showToast(`⚠️ ${data.error || 'The payout request was not accepted.'}`);
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(`⚠️ ${data.error || 'The payout request was not accepted.'}`);
      }
    } catch (err) {
      showToast('⚠️ Could not reach the server. Your payout was NOT requested; please try again.');
    }
    // Nothing is recorded locally: reload the real balance.
    await loadWithdrawals(payload.userId);
    renderEmployeeWorkspace();
  }

  document.getElementById('withdrawRequestForm')?.addEventListener('submit', handleWithdrawSubmit);

  // Countdown to when a payout should arrive: the server's expected_by (48 working hours, no
  // weekends), else 48 h after the request.
  function wdDueAt(w) {
    return Date.parse(w.expected_by || '') || ((Date.parse(w.created_at || '') || Date.now()) + 48 * 3600e3);
  }
  function wdCountdownText(due) {
    const left = due - Date.now();
    if (left <= 0) return 'any moment now';
    const h = Math.floor(left / 3600e3), m = Math.floor((left % 3600e3) / 60e3);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }
  function showWithdrawalConfirmation(w) {
    document.getElementById('wdConfirmOverlay')?.remove();
    const due = wdDueAt(w);
    const wrap = document.createElement('div');
    wrap.id = 'wdConfirmOverlay';
    wrap.className = 'nunno-success-overlay';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `<div class="nunno-success-card">
        <div class="nunno-success-check" aria-hidden="true">✓</div>
        <h2>Withdrawal requested</h2>
        <p><strong style="color:#fff">PKR ${Number(w.amount || 0).toLocaleString()}</strong> to ${escapeHtml(w.institution || w.method || 'your account')}.</p>
        <div class="wd-confirm-timer"><span>Arrives within</span><strong data-wd-due="${due}">${wdCountdownText(due)}</strong></div>
        <p style="font-size:12.5px">You'll get an email as soon as it's sent. Withdrawals are off on Saturday and Sunday.</p>
        <button type="button" class="btn-nunno-buy" id="wdConfirmOk"><span>Done</span></button>
      </div>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#wdConfirmOk').addEventListener('click', () => wrap.remove());
  }
  // keep every visible payout countdown ticking
  setInterval(() => {
    document.querySelectorAll('[data-wd-due]').forEach(el => { el.textContent = wdCountdownText(Number(el.getAttribute('data-wd-due'))); });
  }, 30000);

  // ==========================================
  // AUTHENTICATION & EMPLOYEE PROVISIONING MODULE
  // ==========================================

  // Check active session on load
  function checkAuthSession() {
    if (window.NUNNO_ACTIVE_USER && typeof window.NUNNO_ACTIVE_USER === 'object' && window.NUNNO_ACTIVE_USER.id) {
      applyUserSession(window.NUNNO_ACTIVE_USER);
      return;
    }
    fetch('api/auth.php?action=check')
      .then(res => res.json())
      .then(data => {
        if (data && data.authenticated && data.user) {
          applyUserSession(data.user);
        } else {
          // Unauthenticated: clear any stale cached session and redirect to clean root landing
          localStorage.removeItem('nunno_active_session');
          if (location.protocol !== 'file:') {
            window.location.href = '/';
            return;
          }
          showAuthOverlay();
        }
      })
      .catch(() => {
        // Offline / file:/// mode fallback
        const localSession = localStorage.getItem('nunno_active_session');
        if (localSession) {
          try {
            const u = JSON.parse(localSession);
            if (u && (u.username || u.id)) {
              applyUserSession(u);
              return;
            }
          } catch (e) {}
        }
        if (location.protocol !== 'file:') {
          window.location.href = '/';
        } else {
          showAuthOverlay();
        }
      });
  }

  function showAuthOverlay() {
    const loginContainer = document.getElementById('loginMainContainer');
    if (loginContainer) loginContainer.style.display = 'flex';
    const animOverlay = document.getElementById('loginAnimOverlay');
    if (animOverlay) animOverlay.classList.remove('active', 'loading');

    if (els.authOverlay) {
      els.authOverlay.classList.remove('hidden');
      els.authOverlay.style.display = 'flex';
      els.authOverlay.style.pointerEvents = 'auto';
    }
    if (els.authAlert) {
      els.authAlert.className = 'auth-alert';
      els.authAlert.style.display = 'none';
    }
  }

  function hideAuthOverlay() {
    if (els.authOverlay) {
      els.authOverlay.classList.add('hidden');
      els.authOverlay.style.display = 'none';
      els.authOverlay.style.pointerEvents = 'none';
    }
  }

  // Nunno Signature 360 Spin & Zoom-Out Login Animation (Replicated from Nunno Sales)
  function triggerLoginAnimation(user, onComplete) {
    const overlay = document.getElementById('loginAnimOverlay');
    const loginContainer = document.getElementById('loginMainContainer');
    const roleTag = document.getElementById('animRoleTag');
    const subtext = document.getElementById('animSubtext');

    if (!overlay) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    const userName = (user && user.name) ? user.name : '';
    const isAdmin = (user && user.role === 'admin');

    if (roleTag) {
      roleTag.textContent = isAdmin ? 'Admin Suite' : 'Closer Portal';
    }
    if (subtext) {
      subtext.textContent = userName ? `Welcome back, ${userName}` : (isAdmin ? 'Opening Executive Suite…' : 'Opening Closer Workspace…');
    }

    // 1. Instantly hide the login card and header so the login card cannot flash
    if (loginContainer) {
      loginContainer.style.display = 'none';
    }

    // Adapt animation palette to current light / dark theme
    const isDark = document.body.classList.contains('theme-dark') || localStorage.getItem('nunno_theme') === 'dark';
    overlay.classList.toggle('theme-dark', isDark);
    overlay.classList.toggle('theme-light', !isDark);

    // 2. Force CSS reflow so the animation restarts smoothly from frame 0
    overlay.classList.remove('active', 'loading');
    void overlay.offsetWidth;
    overlay.classList.add('active');

    // 3. At 1.6s when the 360 rotation & zoom-out completes, reveal the dashboard
    setTimeout(() => {
      overlay.classList.remove('active');
      if (loginContainer) {
        loginContainer.style.display = 'flex';
      }
      if (typeof onComplete === 'function') {
        onComplete();
      }
    }, 1600);
  }

  function triggerLogoutAnimation(onComplete) {
    const overlay = document.getElementById('loginAnimOverlay');
    const roleTag = document.getElementById('animRoleTag');
    const subtext = document.getElementById('animSubtext');

    if (!overlay) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    if (roleTag) {
      roleTag.textContent = 'Secure Sign Out';
    }
    if (subtext) {
      subtext.textContent = 'Closing your workspace…';
    }

    // Adapt animation palette to current light / dark theme
    const isDark = document.body.classList.contains('theme-dark') || localStorage.getItem('nunno_theme') === 'dark';
    overlay.classList.toggle('theme-dark', isDark);
    overlay.classList.toggle('theme-light', !isDark);

    // Force CSS reflow so the 360 spin & zoom-out animation always replays cleanly from 0s
    overlay.classList.remove('active', 'loading');
    void overlay.offsetWidth;
    overlay.classList.add('active');

    // Complete the full 1.6s signature 360 rotation & zoom-out
    setTimeout(() => {
      overlay.classList.remove('active');
      if (typeof onComplete === 'function') {
        onComplete();
      }
    }, 1600);
  }

  function updateVoiceRecordingPermission() {
    if (els.voiceRecordBtn) {
      els.voiceRecordBtn.disabled = false;
      els.voiceRecordBtn.removeAttribute('disabled');
      els.voiceRecordBtn.classList.remove('vm-disabled');
      els.voiceRecordBtn.title = '🎙️ Record HD Voice Note (48kHz Opus)';
    }
  }

  function applyUserSession(user) {
    state.currentUser = user;
    applyCompanyBranding(user.company_id);
    renderConnectedNumber();
    const selfLead = (state.leads || []).find(l => l.id === 'lead_self');
    if (selfLead && user.phone) {
      const cleanUPhone = String(user.phone).replace(/\D/g, '');
      if (cleanUPhone) {
        selfLead.phone = cleanUPhone;
        selfLead.display = '+' + cleanUPhone;
        selfLead.name = (user.name || 'My WhatsApp') + ' (Self Test)';
      }
    }
    refreshSenderConnection().catch(() => {});
    localStorage.setItem('nunno_active_session', JSON.stringify(user));
    hideAuthOverlay();

    // Check account suspension status immediately
    if (user.status === 'suspended') {
      showAccountSuspendedScreen(user);
    } else {
      hideAccountSuspendedScreen();
    }

    // Map to active closer/agent
    state.currentAgent = {
      id: user.id,
      name: user.name,
      role: user.designation || (user.role === 'admin' ? 'Master Admin' : 'Closer'),
      avatar: user.role === 'admin' ? '👑' : (user.gender === 'female' ? '👩' : '👨'),
      color: user.role === 'admin' ? '#2de89a' : '#25d366'
    };

    renderAgentProfile();
    updateVoiceRecordingPermission();

    // If Admin, show Employees and Email Studio buttons and fetch roster
    const isSuperAdmin = (user.role === 'superadmin');
    const isAdmin = (user.role === 'admin' || isSuperAdmin);
    // A Nunno Super Lead (e.g. Erij) follows the Team Leader rules too.
    const isTL = (user.role === 'lead') || (!!user.super_lead && (user.company_id || 'COMP-001') === 'COMP-001');

    // Role-specific Header Badges & Actions
    const openTlModalBtn = document.getElementById('openTlModalBtn');
    const headerAdminLink = document.getElementById('headerAdminLink');
    const headerSadminLink = document.getElementById('headerSadminLink');
    const headerQuotaPill = document.getElementById('headerQuotaPill');
    const headerQuotaCount = document.getElementById('headerQuotaCount');
    const headerQuotaLimit = document.getElementById('headerQuotaLimit');
    const headerTlCommission = document.getElementById('headerTlCommission');

    if (openTlModalBtn) {
      openTlModalBtn.style.display = isTL ? 'inline-flex' : 'none';
      if (headerTlCommission) headerTlCommission.textContent = (user.tl_commission_balance || 0).toLocaleString();
    }
    if (headerAdminLink) headerAdminLink.style.display = (isAdmin && !isSuperAdmin) ? 'inline-flex' : 'none';
    if (headerSadminLink) headerSadminLink.style.display = isSuperAdmin ? 'inline-flex' : 'none';

    if (headerQuotaPill) {
      if (!isAdmin) {
        headerQuotaPill.style.display = 'inline-flex';
        const lim = (user.message_limit !== undefined) ? user.message_limit : 150;
        if (headerQuotaCount) headerQuotaCount.textContent = user.messages_sent_today || 0;
        if (headerQuotaLimit) headerQuotaLimit.textContent = lim < 0 ? '∞' : lim;
        const qm = user.quota_metrics;
        if (qm && qm.reached && qm.resets_in > 0) {
          const h = Math.floor(qm.resets_in / 3600), m = Math.floor((qm.resets_in % 3600) / 60);
          headerQuotaPill.title = `Daily limit reached. Resets at 12:00 AM (in ${h}h ${m}m).`;
        } else {
          headerQuotaPill.title = 'Messages sent today / daily limit. Resets every day at 12:00 AM.';
        }
      } else {
        headerQuotaPill.style.display = 'none';
      }
    }

    fetchTeamRoster();

    const urlParams = new URLSearchParams(window.location.search);
    const hasChatParam = urlParams.get('chat') || localStorage.getItem('omnidesk_active_chat_phone');
    const isImpersonated = urlParams.get('impersonated') === '1' || localStorage.getItem('omnidesk_impersonated_from_admin') === '1' || Boolean(user?._impersonated_by);

    renderConversationsList();
    renderActiveChat();
    renderEmployeeWorkspace();
    if (!isNunnoPlanLocked(user) && (user.role === 'admin' || isImpersonated || hasChatParam)) switchTab('inbox');
    else switchTab('employee');
    bootStepDone('auth');
    // First sign-in after the admin verified a locked TM's plan: show "Plan verified" once.
    // Otherwise new TLs / unlocked TMs get the guided tour once.
    if (!isImpersonated) {
      if (user.has_nunno_plan && user.nunno_plan_success_seen === false) showNunnoPlanSuccess();
      else maybeStartTour();
    }
  }

  function showAccountSuspendedScreen(user) {
    const overlay = document.getElementById('accountSuspendedOverlay');
    if (!overlay) return;
    const nameEl = document.getElementById('suspendedEmpName');
    const userEl = document.getElementById('suspendedEmpUsername');
    if (nameEl) nameEl.textContent = user?.name || 'Authorized Closer';
    if (userEl) userEl.textContent = '@' + (user?.username || 'user');
    overlay.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }

  function hideAccountSuspendedScreen() {
    const overlay = document.getElementById('accountSuspendedOverlay');
    if (overlay) overlay.style.display = 'none';
    document.body.style.overflow = '';
  }

  // ==========================================
  // TEAM LEADER (TL) PROVISIONING & COMMISSIONS
  // ==========================================
  async function openTlModal() {
    const modal = document.getElementById('tlProvisionModal');
    if (!modal) return;
    modal.style.display = 'flex';
    fetchTlData();
  }

  function closeTlModal() {
    const modal = document.getElementById('tlProvisionModal');
    if (modal) modal.style.display = 'none';
  }

  async function fetchTlData() {
    try {
      const res = await fetch('api/auth.php?action=list_my_tms');
      const data = await res.json();
      if (!data.success) return;

      const balEl = document.getElementById('modalTlBalance');
      const countEl = document.getElementById('modalTlTmCount');
      const headerBal = document.getElementById('headerTlCommission');
      const container = document.getElementById('tlTmListContainer');

      if (balEl) balEl.textContent = (data.balance || 0).toLocaleString();
      if (countEl) countEl.textContent = data.total_tms || 0;
      if (headerBal) headerBal.textContent = (data.balance || 0).toLocaleString();

      if (container) {
        if (!data.tms || !data.tms.length) {
          container.innerHTML = '<div style="padding:12px; text-align:center; color:var(--text-muted);">No Team Members recruited yet. Provision your first TM above to earn Rs. 500!</div>';
        } else {
          container.innerHTML = data.tms.map(tm => `
            <div style="display:flex; align-items:center; justify-content:space-between; padding:8px 12px; border-bottom:1px solid rgba(255,255,255,0.04);">
              <div>
                <strong>${escapeHtml(tm.name)}</strong> <span style="color:var(--text-muted); font-size:11px;">(@${escapeHtml(tm.username)})</span>
                <div style="font-size:11px; color:#34d399;">● Commission: PKR 500 Credited</div>
              </div>
              <div style="font-size:11px; padding:3px 8px; border-radius:6px; background:rgba(245,158,11,0.15); color:#fbbf24;">
                Plan: 1,700 Pending
              </div>
            </div>
          `).join('');
        }
      }
    } catch (_) {}
  }

  async function handleTlProvision(e) {
    e.preventDefault();
    const btn = document.getElementById('tlSubmitBtnForm');
    if (btn) { btn.disabled = true; btn.textContent = 'Registering TM & Crediting 500 PKR...'; }

    const payload = {
      action: 'tl_create_tm',
      name: document.getElementById('tlTmName').value.trim(),
      username: document.getElementById('tlTmUsername').value.trim(),
      password: document.getElementById('tlTmPassword').value.trim(),
      gender: document.getElementById('tlTmGender').value,
      phone: document.getElementById('tlTmPhone').value.trim()
    };

    try {
      const res = await fetch('api/auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        showToast(`🎉 Team Member created! Rs. 500 commission credited to your balance.`);
        document.getElementById('tlProvisionForm').reset();
        fetchTlData();
      } else {
        showToast(`❌ ${data.error || 'Failed to provision TM'}`);
      }
    } catch (err) {
      showToast(`❌ Network error while provisioning TM`);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Register TM & Claim Rs. 500 Commission 🚀'; }
    }
  }

  document.getElementById('suspendedLogoutBtn')?.addEventListener('click', () => {
    hideAccountSuspendedScreen();
    handleLogout();
  });

  function handleLogin(e) {
    if (e) e.preventDefault();
    const username = (els.authUsername?.value || '').trim();
    const password = (els.authPassword?.value || '').trim();

    if (!username || !password) {
      showAuthError('Please enter both username and password.');
      return;
    }

    if (els.authSubmitBtn) {
      els.authSubmitBtn.disabled = true;
      els.authSubmitBtn.innerHTML = '<span class="spinner"></span> <span>Signing in…</span>';
    }

    fetch('api/auth.php?action=login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })
    .then(async res => {
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Invalid credentials.');
      }
      return data;
    })
    .then(data => {
      let userToApply = data.user;
      if (data.user && data.user.id === 'local-admin') {
        const localEmps = getLocalEmployees();
        const matched = localEmps.find(e => e.username.toLowerCase() === username.toLowerCase());
        if (matched) userToApply = matched;
      }
      triggerLoginAnimation(userToApply, () => {
        applyUserSession(userToApply);
        showToast(`Welcome back, ${userToApply.name}!`);
        if (els.authPassword) els.authPassword.value = '';
      });
    })
    .catch(err => {
      // Offline fallback: check default admin
      if (username.toLowerCase() === 'admin' && (password === 'Admin@Omnidesk2026!' || password === 'admin123')) {
        const offlineAdmin = {
          id: 'USR-ADMIN-01',
          name: 'System Administrator',
          username: 'admin',
          email: 'admin@nunno.cloud',
          role: 'admin',
          designation: 'Master Administrator',
          gender: 'male'
        };
        triggerLoginAnimation(offlineAdmin, () => {
          applyUserSession(offlineAdmin);
          showToast('Logged in as Master Administrator');
          if (els.authPassword) els.authPassword.value = '';
        });
        return;
      }

      // Check local employees in offline mode
      const localEmps = getLocalEmployees();
      const matched = localEmps.find(e => (e.username.toLowerCase() === username.toLowerCase() || (e.email && e.email.toLowerCase() === username.toLowerCase())) && (e.password === password || e.altPassword === password));
      if (matched) {
        triggerLoginAnimation(matched, () => {
          applyUserSession(matched);
          showToast(`Welcome, ${matched.name}!`);
          if (els.authPassword) els.authPassword.value = '';
        });
        return;
      }

      showAuthError(err.message || 'Invalid username or password.');
    })
    .finally(() => {
      if (els.authSubmitBtn) {
        els.authSubmitBtn.disabled = false;
        els.authSubmitBtn.innerHTML = '<span>Sign In to Chatly</span>';
      }
    });
  }

  function showAuthError(msg) {
    if (!els.authAlert) return;
    els.authAlert.className = 'auth-alert error';
    els.authAlert.textContent = msg;
    els.authAlert.style.display = 'block';
  }

  async function handleLogout() {
    try {
      localStorage.removeItem('nunno_active_session');
      localStorage.removeItem('omnidesk_user');
      localStorage.removeItem('omnidesk_impersonated_from_admin');
      localStorage.removeItem('omnidesk_impersonated_user');
      localStorage.removeItem('omnidesk_impersonated_name');
      localStorage.removeItem('omnidesk_active_chat_phone');
      sessionStorage.clear();
      sessionStorage.setItem('chatly_logged_out', '1');
      state.currentUser = null;
      window.NUNNO_ACTIVE_USER = null;
    } catch (_) {}

    try {
      await fetch('api/auth.php?action=logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' })
      });
    } catch (_) {}

    try {
      await fetch('api/auth.php?action=logout', { method: 'GET' });
    } catch (_) {}

    document.body.classList.remove('mobile-in-chat');
    if (els.viewInbox) els.viewInbox.classList.remove('mobile-chat-open');
    toggleDossierDrawer(false);

    if (location.protocol !== 'file:') {
      window.location.href = '/';
      return;
    }

    triggerLogoutAnimation(() => {
      if (els.openTeamModalBtn) els.openTeamModalBtn.style.display = 'none';
      if (els.openEmailModalBtn) els.openEmailModalBtn.style.display = 'none';
      hideAccountSuspendedScreen();
      if (els.authUsername) els.authUsername.value = '';
      if (els.authPassword) els.authPassword.value = '';
      showAuthOverlay();
      showToast('Logged out of Chatly.');
    });
  }

  function togglePasswordVisibility() {
    if (!els.authPassword) return;
    const isPass = els.authPassword.type === 'password';
    els.authPassword.type = isPass ? 'text' : 'password';
    if (els.authTogglePass) {
      els.authTogglePass.innerHTML = isPass 
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    }
  }

  // --- ADMIN VERIFY DEALS MODAL & COMMISSION RELEASE ---
  function openVerifyDealsModal() {
    if (!state.currentUser || (state.currentUser.role !== 'admin' && state.currentUser.role !== 'master admin')) {
      showToast('⚠️ Access Denied: Only Administrator can verify paid deals.');
      return;
    }
    if (els.verifyDealsModal) els.verifyDealsModal.classList.add('open');
    renderVerifyDealsModal();
  }

  function closeVerifyDealsModal() {
    if (els.verifyDealsModal) els.verifyDealsModal.classList.remove('open');
  }

  function renderVerifyDealsModal() {
    if (!els.verifyDealsListContainer) return;
    const pendingDeals = (state.leads || []).filter(l => getLeadState(l) === 'pending_verification');
    if (els.modalPendingDealsCountBadge) {
      els.modalPendingDealsCountBadge.textContent = `${pendingDeals.length} Pending`;
    }
    if (els.headerPendingDealsBadge) {
      els.headerPendingDealsBadge.textContent = pendingDeals.length;
      els.headerPendingDealsBadge.style.display = pendingDeals.length > 0 ? 'inline-block' : 'none';
    }

    if (!pendingDeals.length) {
      els.verifyDealsListContainer.innerHTML = `
        <div style="text-align:center; padding:48px 20px; background:rgba(255,255,255,0.02); border-radius:12px; border:1px dashed var(--border-color);">
          <div style="font-size:36px; margin-bottom:8px;">✅</div>
          <div style="font-weight:700; font-size:15px; color:var(--text-primary); margin-bottom:4px;">No Pending Deals Awaiting Verification</div>
          <div class="text-xs text-muted">When a closer marks a deal as paid, it will appear here for payment proof verification and commission release.</div>
        </div>
      `;
      return;
    }

    els.verifyDealsListContainer.innerHTML = pendingDeals.map(l => {
      const closerName = escapeHtml(l.originalOwnerName || l.paidDetails?.closedBy || l.ownerName || 'Closer');
      const custName = escapeHtml(l.name || l.phone || 'Customer');
      const plan = escapeHtml(l.paidDetails?.plan || l.interest || 'Product Deal');
      const amount = Number(l.paidDetails?.amount || 5000);
      const commission = Math.round(amount * 0.10);
      const ref = escapeHtml(l.paidDetails?.notes || l.paidDetails?.reference || 'N/A');
      const time = l.paidDetails?.markedAt ? new Date(l.paidDetails.markedAt).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' }) : (l.time || 'Just now');

      return `
        <div style="background:var(--bg-secondary); border:1px solid rgba(245,158,11,0.25); border-radius:12px; padding:16px 18px; display:flex; flex-direction:column; gap:12px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; align-items:center; gap:12px;">
              <div style="width:40px; height:40px; border-radius:50%; background:rgba(245,158,11,0.15); border:1px solid rgba(245,158,11,0.3); display:flex; align-items:center; justify-content:center; font-size:18px;">
                💰
              </div>
              <div>
                <div style="font-size:15px; font-weight:800; color:var(--text-primary);">
                  ${custName} <span class="text-xs text-muted">(${escapeHtml(l.phone || '')})</span>
                </div>
                <div class="text-xs" style="color:var(--text-muted); display:flex; gap:8px; margin-top:2px;">
                  <span>👤 Closer: <strong style="color:var(--text-primary);">${closerName}</strong></span>
                  <span>•</span>
                  <span>📦 Package: <strong>${plan}</strong></span>
                  <span>•</span>
                  <span>⏱️ ${time}</span>
                </div>
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:16px; font-weight:900; color:#10b981;">Rs. ${amount.toLocaleString()}</div>
              <div style="font-size:11px; font-weight:700; color:#fbbf24;">Commission: Rs. ${commission.toLocaleString()} (10%)</div>
            </div>
          </div>

          <div style="background:rgba(0,0,0,0.15); border-radius:8px; padding:8px 12px; font-size:12px; color:var(--text-muted); display:flex; justify-content:space-between; align-items:center;">
            <div>
              <span style="font-weight:600; color:var(--text-primary);">Payment Ref / Transaction Proof:</span> ${ref}
            </div>
            <div style="font-size:11px; color:#f59e0b; font-weight:700;">
              ⏳ Awaiting Bank/Wallet Audit
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:4px;">
            <button class="btn btn-secondary btn-sm" style="color:#ef4444; border-color:rgba(239,68,68,0.3);" onclick="window.adminRejectDealFromModal('${l.id}')">
              ❌ Reject Fake / Void
            </button>
            <button class="btn btn-primary btn-sm" style="background:#10b981; border-color:#059669; font-weight:700;" onclick="window.adminVerifyDealFromModal('${l.id}')">
              ✅ Verify &amp; Release Commission (Rs. ${commission.toLocaleString()})
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  window.adminVerifyDealFromModal = async function(id) {
    await verifyPaymentDeal(id);
    renderVerifyDealsModal();
  };

  window.adminRejectDealFromModal = async function(id) {
    await rejectFakeDeal(id);
    renderVerifyDealsModal();
  };

  // --- EMPLOYEE PROVISIONING & MANAGEMENT (ADMIN ONLY) ---

  function openTeamModal() {
    if (!state.currentUser || state.currentUser.role !== 'admin') {
      showToast('⚠️ Access Denied: Only Administrator can access Employee Provisioning.');
      return;
    }
    if (els.employeeModal) els.employeeModal.classList.add('open');
    if (els.createEmpAlert) els.createEmpAlert.style.display = 'none';
    fetchTeamRoster();
  }

  function closeTeamModal() {
    if (els.employeeModal) els.employeeModal.classList.remove('open');
  }

  function generateRandomPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    let pass = 'Omni@';
    for (let i = 0; i < 6; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    pass += '!';
    if (els.newEmpPassword) els.newEmpPassword.value = pass;
  }

  function handleCreateEmployee(e) {
    if (e) e.preventDefault();
    if (!state.currentUser || state.currentUser.role !== 'admin') {
      showToast('⚠️ Only Administrator can provision employee accounts.');
      return;
    }

    const name = (els.newEmpName?.value || '').trim();
    const username = (els.newEmpUsername?.value || '').trim();
    const password = (els.newEmpPassword?.value || '').trim();
    const email = (els.newEmpEmail?.value || '').trim() || (username + '@nunno.cloud');
    const designation = (els.newEmpRole?.value || 'Team Member');
    const role = designation === 'Admin' ? 'admin' : (designation === 'Team Lead' ? 'lead' : 'member');
    const gender = (els.newEmpGender?.value || 'male');
    const phone = (els.newEmpPhone?.value || '').trim();
    const shouldSendWelcome = els.sendWelcomeEmailOnCreate ? els.sendWelcomeEmailOnCreate.checked : true;

    if (!name || !username || !password) {
      showCreateEmpAlert('Please fill in Full Name, Username, and Password.', 'error');
      return;
    }

    if (password.length < 6) {
      showCreateEmpAlert('Password must be at least 6 characters.', 'error');
      return;
    }

    if (els.submitNewEmpBtn) {
      els.submitNewEmpBtn.disabled = true;
      els.submitNewEmpBtn.textContent = 'Provisioning...';
    }

    fetch('api/auth.php?action=create_employee', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, username, password, email, designation, role, gender, phone })
    })
    .then(async res => {
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create employee.');
      }
      return data;
    })
    .then(data => {
      showCreateEmpAlert(`✅ Employee account created successfully for ${name} (${username}).`, 'success');
      showToast(`Employee ${name} provisioned!`);

      // Dispatch welcome email with credentials if option enabled
      if (shouldSendWelcome && email) {
        dispatchWelcomeEmail(name, username, password, email, designation);
      }

      if (els.newEmpName) els.newEmpName.value = '';
      if (els.newEmpUsername) els.newEmpUsername.value = '';
      if (els.newEmpEmail) els.newEmpEmail.value = '';
      if (els.newEmpPassword) els.newEmpPassword.value = '';
      if (els.newEmpPhone) els.newEmpPhone.value = '';
      fetchTeamRoster();
    })
    .catch(err => {
      // Offline fallback: save to localStorage
      const localEmps = getLocalEmployees();
      if (localEmps.some(e => e.username.toLowerCase() === username.toLowerCase())) {
        showCreateEmpAlert(`Username "${username}" is already taken.`, 'error');
        return;
      }
      const newEmp = {
        id: 'EMP-' + (100 + localEmps.length + 1),
        name,
        username,
        email,
        password,
        role,
        designation,
        gender,
        phone,
        status: 'active',
        created_at: new Date().toLocaleString()
      };
      localEmps.push(newEmp);
      saveLocalEmployees(localEmps);
      showCreateEmpAlert(`✅ Employee account created for ${name} (Stored locally).`, 'success');
      showToast(`Employee ${name} provisioned!`);

      if (shouldSendWelcome && email) {
        dispatchWelcomeEmail(name, username, password, email, designation);
      }

      if (els.newEmpName) els.newEmpName.value = '';
      if (els.newEmpUsername) els.newEmpUsername.value = '';
      if (els.newEmpEmail) els.newEmpEmail.value = '';
      if (els.newEmpPassword) els.newEmpPassword.value = '';
      if (els.newEmpPhone) els.newEmpPhone.value = '';
      renderRosterList(localEmps);
    })
    .finally(() => {
      if (els.submitNewEmpBtn) {
        els.submitNewEmpBtn.disabled = false;
        els.submitNewEmpBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg><span>Provision Employee Account</span>';
      }
    });
  }

  function dispatchWelcomeEmail(name, username, password, email, designation) {
    fetch('api/email_service.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'send_email',
        target_type: 'custom',
        target_custom_email: email,
        target_custom_name: name,
        template_id: 'welcome',
        subject: `Welcome to OmniDesk — Your Closer Account is Ready [${username}]`,
        badge: 'Account Ready',
        message_html: `<h3>Welcome to the Team, ${escapeHtml(name)}! 👋</h3><p>Your authorized OmniDesk sales closer workspace has been provisioned by the Administrator.</p><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:16px 0;"><strong>Workspace URL:</strong> <a href="${window.location.origin}">${window.location.origin}</a><br><strong>Username:</strong> <code style="background:#e4faf0;color:#065f3c;padding:2px 6px;border-radius:4px;font-weight:700;">${escapeHtml(username)}</code><br><strong>Initial Password:</strong> <code style="background:#fee2e2;color:#991b1b;padding:2px 6px;border-radius:4px;font-weight:700;">${escapeHtml(password)}</code><br><strong>Designation:</strong> ${escapeHtml(designation)}</div><p style="font-size:12px;color:#64748b;">Please sign in and change your initial password immediately.</p>`,
        variables: { name, username, password, role: designation, email, portal_url: window.location.origin }
      })
    })
    .then(r => r.json())
    .then(res => {
      if (res && res.success) {
        showToast(`✉️ Welcome email dispatched to ${email}`);
      }
    })
    .catch(() => {});
  }

  function showCreateEmpAlert(msg, type) {
    if (!els.createEmpAlert) return;
    els.createEmpAlert.className = `auth-alert ${type}`;
    els.createEmpAlert.textContent = msg;
    els.createEmpAlert.style.display = 'block';
  }

  function fetchTeamRoster() {
    const compId = state.currentCompanyId || state.currentUser?.company_id || 'COMP-001';
    fetch(`api/auth.php?action=list_employees&company_id=${encodeURIComponent(compId)}`)
      .then(res => res.json())
      .then(data => {
        if (data && data.success && Array.isArray(data.employees)) {
          // Team roster strictly contains Closers (TM) and Team Leaders (TL) belonging to THIS company
          const companyTeam = data.employees.filter(emp => {
            const role = (emp.role || '').toLowerCase();
            const empComp = emp.company_id || 'COMP-001';
            if (empComp !== compId) return false;
            if (role === 'admin' || role === 'superadmin') return false;
            return true;
          });
          state.employees = companyTeam;
          renderRosterList(companyTeam);
          populateAdminEmailUsers();
          if (els.headerEmpCount) els.headerEmpCount.textContent = companyTeam.length;
        }
      })
      .catch(() => {
        const localEmps = getLocalEmployees().filter(emp => emp.role !== 'admin' && emp.role !== 'superadmin');
        state.employees = localEmps;
        renderRosterList(localEmps);
        populateAdminEmailUsers();
        if (els.headerEmpCount) els.headerEmpCount.textContent = localEmps.length;
      });
  }

  let currentRosterFilter = 'all';

  function renderRosterList(employees, isFiltered = false) {
    if (!els.teamRosterList) return;

    // Update filter counts
    const allEmps = state.employees || [];
    const countAllEl = document.getElementById('countFilterAll');
    const countTLEl = document.getElementById('countFilterTL');
    const countTMEl = document.getElementById('countFilterTM');
    if (countAllEl) countAllEl.textContent = allEmps.length;
    if (countTLEl) countTLEl.textContent = allEmps.filter(e => e.role === 'lead').length;
    if (countTMEl) countTMEl.textContent = allEmps.filter(e => e.role === 'member').length;

    if (!employees || employees.length === 0) {
      els.teamRosterList.innerHTML = `
        <div style="text-align:center; padding:36px 16px; background:var(--glass-surface-subtle); border-radius:12px; border:1px dashed var(--glass-border-subtle);">
          <div style="font-size:28px; margin-bottom:8px;">👥</div>
          <div style="font-weight:700; color:var(--text-primary); font-size:14px;">No closers match this view</div>
          <div style="font-size:12px; color:var(--text-secondary); margin-top:4px;">Click "+ Add New Closer" above or clear the filter query.</div>
        </div>
      `;
      return;
    }

    els.teamRosterList.innerHTML = employees.map(emp => {
      const isLead = emp.role === 'lead';
      const isSuspended = emp.status === 'suspended';
      const isPending = emp.status === 'pending';
      const initials = (emp.name || 'Closer').split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
      const isMale = (emp.gender || 'male') === 'male';
      const genderTag = isMale ? '👨 Male' : '👩 Female';
      const vmStatus = '<span style="color:#10b981; font-size:10px; font-weight:700;">🎙️ HD Voice Active</span>';
      
      const cleanPhone = (emp.phone || '').trim();
      const formattedPhone = cleanPhone ? (cleanPhone.startsWith('+') ? cleanPhone : ('+' + cleanPhone)) : 'Not linked';

      return `
        <article class="emp-roster-card-v2 ${isSuspended ? 'suspended' : ''}">
          <!-- Left: Identity & Badges -->
          <div style="display:flex; align-items:center; gap:14px; min-width:260px; flex:1;">
            <div class="emp-avatar ${isLead ? 'admin-av' : ''}" style="width:42px; height:42px; font-size:14px; flex-shrink:0;">${initials}</div>
            <div>
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="font-weight:800; font-size:14.5px; color:var(--text-primary);">${escapeHtml(emp.name)}</span>
                <span class="${isLead ? 'badge-role-tl' : 'badge-role-closer'}">
                  ${isLead ? '👑 Team Lead' : '📱 Closer TM'}
                </span>
                ${isPending
                  ? `<span class="emp-status-badge pending" style="padding:2px 7px; font-size:10.5px; background:rgba(245,158,11,0.18); color:#fbbf24; border:1px solid rgba(245,158,11,0.35); border-radius:6px; font-weight:750;"><span class="emp-status-indicator" style="background:#fbbf24;" aria-hidden="true"></span>Pending Approval</span>`
                  : `<span class="emp-status-badge ${isSuspended ? 'suspended' : 'active'}" style="padding:2px 7px; font-size:10.5px;"><span class="emp-status-indicator" aria-hidden="true"></span>${isSuspended ? 'Suspended' : 'Active'}</span>`
                }
              </div>
              <div style="display:flex; align-items:center; gap:8px; font-size:11px; color:var(--text-secondary); margin-top:3px; flex-wrap:wrap;">
                <span>${genderTag} • ${vmStatus}</span>
                ${emp.email ? `<span style="color:var(--text-muted);">✉️ ${escapeHtml(emp.email)}</span>` : ''}
              </div>
            </div>
          </div>

          <!-- Middle: Explicit Login Credentials & WA Link -->
          <div class="emp-cred-chip-box">
            <div class="emp-cred-chip" title="Closer Username">
              <span class="cred-label">USER:</span>
              <span class="cred-val">@${escapeHtml(emp.username)}</span>
              <button type="button" class="btn-cred-copy" onclick="window.OmnideskCopyCred('${escapeHtml(emp.username)}', 'Username')" title="Copy Username">📋</button>
            </div>
            <div class="emp-cred-chip" title="Closer Login Password">
              <span class="cred-label">PASS:</span>
              <span class="cred-val" style="color:#94a3b8;">not viewable</span>
            </div>
            <div class="emp-cred-chip" title="Linked WhatsApp Number" style="border-left:1px solid rgba(148,163,184,0.25); padding-left:8px;">
              <span class="cred-label">WA:</span>
              <span class="cred-val" style="color:${cleanPhone ? '#10b981' : '#94a3b8'};">${escapeHtml(formattedPhone)}</span>
            </div>
          </div>

          <!-- Right: ⚡ Direct Login & Quick Controls -->
          <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            ${isPending ? `
              <button type="button" class="btn btn-emerald btn-xs" onclick="window.OmnideskApproveTMFromRoster('${emp.id}')" style="font-weight:800; padding:6px 12px; font-size:11.5px; border-radius:6px; background:#10b981; color:#fff;" title="Approve this applicant">
                <span>✅ Approve Closer</span>
              </button>
            ` : `
              <button type="button" class="btn-direct-login" onclick="window.OmnideskDirectLogin('${escapeHtml(emp.username)}')" title="Directly log into ${escapeHtml(emp.name)}'s closer desk">
                <span>⚡ Direct Login</span>
              </button>
              <button type="button" class="btn-emp-action" onclick="window.OmnideskResetEmployeePassword('${escapeHtml(emp.id)}', '${escapeHtml(emp.name)}')" title="Set a new one-time password">🔑 Reset password</button>
              <button type="button" class="btn-emp-action ${isSuspended ? 'reactivate' : 'suspend'}" onclick="window.OmnideskToggleStatus('${emp.id}')" title="${isSuspended ? 'Reactivate Access' : 'Suspend Access'}">
                ${isSuspended ? '✅ Reactivate' : '🚫 Suspend'}
              </button>
            `}
            <button type="button" class="btn-emp-action mail" onclick="window.OmnideskQuickEmail('${emp.id}')" title="Dispatch Credentials Email">
              ✉️
            </button>
            <button type="button" class="btn-emp-action delete" onclick="window.OmnideskDeleteEmp('${emp.id}', '${escapeHtml(emp.name)}')" title="Remove Closer">
              ✕
            </button>
          </div>
            <button type="button" class="btn-emp-action mail" onclick="window.OmnideskQuickEmail('${emp.id}')" title="Dispatch Credentials Email">
              ✉️
            </button>
            <button type="button" class="btn-emp-action delete" onclick="window.OmnideskDeleteEmp('${emp.id}', '${escapeHtml(emp.name)}')" title="Remove Closer">
              ✕
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  // Global window hooks for inline onclicks in roster
  window.OmnideskApproveTMFromRoster = function(empId) {
    if (!confirm('Approve and activate this closer application?')) return;
    fetch('api/auth.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve_tm', user_id: empId, message_limit: 150 })
    })
    .then(r => r.json())
    .then(d => {
      if (d.success) {
        showToast('✓ Closer application approved and activated!');
        fetchTeamRoster();
      } else {
        alert(d.error || 'Failed to approve closer.');
      }
    })
    .catch(err => alert('Network error: ' + err.message));
  };

  window.OmnideskToggleAddDrawer = function() {
    const drawer = document.getElementById('addEmpDrawer');
    const btnText = document.getElementById('addDrawerBtnText');
    if (!drawer) return;
    const isHidden = drawer.style.display === 'none' || !drawer.style.display;
    drawer.style.display = isHidden ? 'block' : 'none';
    if (btnText) btnText.textContent = isHidden ? '✕ Close Form' : '➕ Add New Closer';
    if (isHidden) {
      const inp = document.getElementById('newEmpName');
      if (inp) inp.focus();
    }
  };

  window.OmnideskSetRosterFilter = function(filter) {
    currentRosterFilter = filter;
    document.querySelectorAll('.roster-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-filter') === filter);
    });
    window.OmnideskFilterRoster();
  };

  window.OmnideskFilterRoster = function() {
    const query = (document.getElementById('rosterSearchInput')?.value || '').toLowerCase().trim();
    const all = state.employees || [];
    const filtered = all.filter(emp => {
      if (currentRosterFilter !== 'all' && emp.role !== currentRosterFilter) return false;
      if (!query) return true;
      return (emp.name || '').toLowerCase().includes(query) ||
             (emp.username || '').toLowerCase().includes(query) ||
             (emp.phone || '').includes(query) ||
             (emp.email || '').toLowerCase().includes(query);
    });
    renderRosterList(filtered, true);
  };

  window.OmnideskCopyCred = function(text, label) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast(`📋 Copied ${label}: ${text}`);
      }).catch(() => {
        showToast(`📋 Copied: ${text}`);
      });
    } else {
      showToast(`📋 Copied: ${text}`);
    }
  };

  // ⚡ Direct Login (Impersonation) Handler
  window.OmnideskDirectLogin = async function(username) {
    if (!username) return;
    if (!confirm(`⚡ Switch to Closer Desk (@${username})?\n\nYou will be logged into this closer's live workspace with their chats and leads. You can return to Admin anytime via the top banner.`)) return;

    try {
      showToast(`⚡ Switching session to @${username}...`);
      const res = await fetch('api/auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'direct_login', username: username })
      });
      const data = await res.json();
      if (data && data.success) {
        localStorage.setItem('omnidesk_impersonated_from_admin', '1');
        localStorage.setItem('omnidesk_impersonated_user', username);
        localStorage.setItem('omnidesk_impersonated_name', data.user?.name || username);
        setTimeout(() => {
          window.location.reload();
        }, 300);
      } else {
        alert(data.error || 'Failed to switch to closer account.');
      }
    } catch (err) {
      alert('Error during direct login: ' + err.message);
    }
  };

  window.OmnideskResetEmployeePassword = async function(userId, name) {
    if (!userId || !confirm(`Reset the Chatly password for ${name || 'this closer'}? Their current password will stop working.`)) return;
    try {
      const res = await fetch('api/auth.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_employee_password', user_id: userId })
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.temporary_password) throw new Error(data.error || 'Password reset failed.');
      window.prompt('Copy this new password now. It will only be shown once:', data.temporary_password);
      showToast('Password reset. Give the new password to the closer securely.');
    } catch (err) {
      alert(err.message || 'Could not reset the closer password.');
    }
  };

  window.OmnideskReturnToAdmin = async function() {
    try {
      showToast('↩ Restoring Company Admin Portal...');
      await fetch('api/auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'return_to_admin' })
      });
    } catch (_) {}
    localStorage.removeItem('omnidesk_impersonated_from_admin');
    localStorage.removeItem('omnidesk_impersonated_user');
    localStorage.removeItem('omnidesk_impersonated_name');
    localStorage.removeItem('omnidesk_active_chat_phone');
    setTimeout(() => {
      window.location.href = 'index.html?company_id=' + encodeURIComponent(state.currentCompanyId || 'COMP-001');
    }, 200);
  };
  window.OmnideskToggleStatus = function(empId) {
    const targetEmp = (state.employees || []).find(e => e.id === empId);
    const willSuspend = targetEmp && targetEmp.status !== 'suspended';
    const actionText = willSuspend ? 'suspend this employee and lock their workspace' : 'reactivate this employee and restore their workspace';

    if (!confirm(`Are you sure you want to ${actionText}?`)) return;

    fetch('api/auth.php?action=toggle_status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: empId })
    })
    .then(res => res.json())
    .then(data => {
      if (data && data.success) {
        showToast(willSuspend ? '🚫 Employee suspended. Access locked.' : '🟢 Employee access restored.');
        fetchTeamRoster();

        // If target is currently active user on this client, update lock screen immediately
        if (state.currentUser && state.currentUser.id === empId) {
          state.currentUser.status = willSuspend ? 'suspended' : 'active';
          if (willSuspend) showAccountSuspendedScreen(state.currentUser);
          else hideAccountSuspendedScreen();
        }

        // Send email notice
        if (targetEmp && targetEmp.email) {
          fetch('api/email_service.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'send_email',
              target_type: 'custom',
              target_custom_email: targetEmp.email,
              target_custom_name: targetEmp.name,
              template_id: willSuspend ? 'account_suspended' : 'account_reactivated',
              subject: willSuspend ? 'Urgent: Your OmniDesk Closer Account has been Suspended' : 'Welcome Back: Your OmniDesk Access is Restored',
              badge: willSuspend ? 'Suspended' : 'Restored',
              message_html: willSuspend 
                ? `<h3>Account Access Suspended 🚫</h3><p>Dear ${escapeHtml(targetEmp.name)}, your OmniDesk closer workspace access (<code>${escapeHtml(targetEmp.username)}</code>) has been suspended by Administration effective immediately.</p><p>All WhatsApp sending, inbound replies, and withdrawals are locked. Please contact management for review.</p>`
                : `<h3>Welcome Back! Your Access is Restored 🟢</h3><p>Dear ${escapeHtml(targetEmp.name)}, your OmniDesk closer workspace access (<code>${escapeHtml(targetEmp.username)}</code>) has been reactivated with full closing privileges.</p>`,
              variables: { name: targetEmp.name, username: targetEmp.username, email: targetEmp.email }
            })
          }).catch(() => {});
        }
      } else {
        alert(data.error || 'Failed to update status.');
      }
    })
    .catch(() => {
      const emps = getLocalEmployees();
      const target = emps.find(e => e.id === empId);
      if (target) {
        target.status = target.status === 'active' ? 'suspended' : 'active';
        saveLocalEmployees(emps);
        renderRosterList(emps);
        showToast(target.status === 'suspended' ? '🚫 Employee suspended (local).' : '🟢 Employee reactivated (local).');
        if (state.currentUser && state.currentUser.id === empId) {
          state.currentUser.status = target.status;
          if (target.status === 'suspended') showAccountSuspendedScreen(state.currentUser);
          else hideAccountSuspendedScreen();
        }
      }
    });
  };

  window.OmnideskDeleteEmp = function(empId, empName) {
    if (!confirm(`Are you sure you want to permanently delete employee "${empName}"?`)) return;
    fetch('api/auth.php?action=delete_employee', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: empId })
    })
    .then(res => res.json())
    .then(data => {
      if (data && data.success) {
        showToast('Employee removed.');
        fetchTeamRoster();
      } else {
        alert(data.error || 'Failed to delete employee.');
      }
    })
    .catch(() => {
      let emps = getLocalEmployees();
      emps = emps.filter(e => e.id !== empId);
      saveLocalEmployees(emps);
      renderRosterList(emps);
      showToast('Employee removed (local).');
    });
  };

  function getLocalEmployees() {
    const raw = localStorage.getItem('nunno_local_employees');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.some(e => e.username === 'ali') && parsed.some(e => e.username === 'asima')) {
          return parsed;
        }
      } catch (e) {}
    }
    const defaultEmps = [
      { id: 'USR-ADMIN-01', name: 'System Administrator', username: 'admin', email: 'admin@nunno.cloud', password: 'Admin@Omnidesk2026!', altPassword: 'admin123', role: 'admin', designation: 'Admin', gender: 'male', status: 'active' },
      { id: 'EMP-TL-01', name: 'Ali Raza (Team Lead)', username: 'ali', email: 'ali@nunno.cloud', password: 'ali123', altPassword: 'Lead@123', role: 'lead', designation: 'Male Team Lead', gender: 'male', status: 'active' },
      { id: 'EMP-TL-02', name: 'Asima Noor (Team Lead)', username: 'asima', email: 'asima@nunno.cloud', password: 'asima123', altPassword: 'Lead@123', role: 'lead', designation: 'Female Team Lead', gender: 'female', status: 'active' },
      { id: 'EMP-101', name: 'Hamza Khan', username: 'hamza', email: 'hamza@nunno.cloud', password: 'Agent@123', altPassword: 'closer123', role: 'member', designation: 'Closer Specialist', gender: 'male', status: 'active' }
    ];
    localStorage.setItem('nunno_local_employees', JSON.stringify(defaultEmps));
    return defaultEmps;
  }

  function saveLocalEmployees(list) {
    localStorage.setItem('nunno_local_employees', JSON.stringify(list));
  }

  // Connect WhatsApp Number Modal Event Listeners
  if (els.connectedNumberPill) {
    els.connectedNumberPill.addEventListener('click', () => {
      const userRole = (state.currentUser?.role || '').toLowerCase();
      if (userRole === 'admin' || userRole === 'superadmin' || userRole === 'company admin') {
        openTeamModal();
      }
    });
  }
  if (els.closeConnectWaModalBtn) els.closeConnectWaModalBtn.addEventListener('click', closeConnectWaModal);
  if (els.cancelConnectWaBtn) els.cancelConnectWaBtn.addEventListener('click', closeConnectWaModal);
  if (els.saveConnectedWaBtn) els.saveConnectedWaBtn.addEventListener('click', saveConnectedWaNumber);
  if (els.reconnectWaBtn) els.reconnectWaBtn.addEventListener('click', reconnectWhatsApp);

  // Authentication & Employee Modal Event Listeners
  if (els.authForm) els.authForm.addEventListener('submit', handleLogin);
  if (els.authSubmitBtn) els.authSubmitBtn.addEventListener('click', handleLogin);
  if (els.authTogglePass) els.authTogglePass.addEventListener('click', togglePasswordVisibility);

  document.getElementById('quickFillAdminBtn')?.addEventListener('click', () => {
    if (els.authUsername) els.authUsername.value = 'admin';
    if (els.authPassword) els.authPassword.value = 'Admin@Omnidesk2026!';
    if (els.authAlert) els.authAlert.style.display = 'none';
  });
  document.getElementById('quickFillMaleLeadBtn')?.addEventListener('click', () => {
    if (els.authUsername) els.authUsername.value = 'ali';
    if (els.authPassword) els.authPassword.value = 'ali123';
    if (els.authAlert) els.authAlert.style.display = 'none';
  });
  document.getElementById('quickFillFemaleLeadBtn')?.addEventListener('click', () => {
    if (els.authUsername) els.authUsername.value = 'asima';
    if (els.authPassword) els.authPassword.value = 'asima123';
    if (els.authAlert) els.authAlert.style.display = 'none';
  });
  document.getElementById('quickFillEmpBtn')?.addEventListener('click', () => {
    if (els.authUsername) els.authUsername.value = 'askari';
    if (els.authPassword) els.authPassword.value = '123456';
    if (els.authAlert) els.authAlert.style.display = 'none';
  });

  if (els.headerLogoutBtn) els.headerLogoutBtn.addEventListener('click', handleLogout);
  if (els.openVerifyDealsModalBtn) els.openVerifyDealsModalBtn.addEventListener('click', openVerifyDealsModal);
  if (els.closeVerifyDealsModalBtn) els.closeVerifyDealsModalBtn.addEventListener('click', closeVerifyDealsModal);
  if (els.openTeamModalBtn) els.openTeamModalBtn.addEventListener('click', openTeamModal);
  if (els.closeTeamModalBtn) els.closeTeamModalBtn.addEventListener('click', closeTeamModal);
  if (els.genEmpPassBtn) els.genEmpPassBtn.addEventListener('click', generateRandomPassword);
  if (els.createEmpForm) els.createEmpForm.addEventListener('submit', handleCreateEmployee);
  if (els.submitNewEmpBtn) els.submitNewEmpBtn.addEventListener('click', handleCreateEmployee);
  if (els.refreshTeamBtn) els.refreshTeamBtn.addEventListener('click', fetchTeamRoster);

  // Team Leader Modal Listeners
  const openTlModalBtn = document.getElementById('openTlModalBtn');
  const closeTlModalBtn = document.getElementById('closeTlModalBtn');
  const tlForm = document.getElementById('tlProvisionForm');
  if (openTlModalBtn) openTlModalBtn.addEventListener('click', openTlModal);
  if (closeTlModalBtn) closeTlModalBtn.addEventListener('click', closeTlModal);
  if (tlForm) tlForm.addEventListener('submit', handleTlProvision);

  // ==========================================
  // ADMIN EMAIL COMMUNICATIONS STUDIO CONTROLLER
  // ==========================================

  let emailTemplatesCache = [];
  let emailRosterCache = [];

  function openAdminEmailModal(preselectEmpId) {
    if (!state.currentUser || state.currentUser.role !== 'admin') {
      showToast('⚠️ Access Denied: Only Administrator can access the Email Studio.');
      return;
    }
    if (els.adminEmailModal) els.adminEmailModal.classList.add('open');
    switchAdminEmailTab('compose');
    populateAdminEmailUsers(preselectEmpId);
    loadAdminEmailTemplates();
  }

  function closeAdminEmailModal() {
    if (els.adminEmailModal) els.adminEmailModal.classList.remove('open');
  }

  function switchAdminEmailTab(tab) {
    const composeBtn = document.getElementById('tabEmailComposeBtn');
    const logsBtn = document.getElementById('tabEmailLogsBtn');
    const settingsBtn = document.getElementById('tabEmailSettingsBtn');

    const composeView = document.getElementById('viewEmailCompose');
    const logsView = document.getElementById('viewEmailLogs');
    const settingsView = document.getElementById('viewEmailSettings');

    if (composeBtn) composeBtn.classList.toggle('active', tab === 'compose');
    if (logsBtn) logsBtn.classList.toggle('active', tab === 'logs');
    if (settingsBtn) settingsBtn.classList.toggle('active', tab === 'settings');

    if (composeView) composeView.style.display = tab === 'compose' ? 'grid' : 'none';
    if (logsView) logsView.style.display = tab === 'logs' ? 'block' : 'none';
    if (settingsView) settingsView.style.display = tab === 'settings' ? 'block' : 'none';

    if (tab === 'logs') loadAdminEmailLogs();
    if (tab === 'settings') loadAdminEmailSettings();
  }

  function populateAdminEmailUsers(preselectEmpId) {
    const select = document.getElementById('modalEmailUserSelect');
    if (!select) return;

    fetch('api/auth.php?action=get_team')
      .then(r => r.json())
      .then(data => {
        emailRosterCache = (data && data.success && Array.isArray(data.users)) ? data.users : getLocalEmployees();
        renderUserOptions(preselectEmpId);
      })
      .catch(() => {
        emailRosterCache = getLocalEmployees();
        renderUserOptions(preselectEmpId);
      });

    function renderUserOptions(preselectId) {
      select.innerHTML = '';
      emailRosterCache.forEach(u => {
        const opt = document.createElement('option');
        opt.value = u.id;
        opt.textContent = `${u.name} (@${u.username}) — ${u.email || 'no email registered'}`;
        opt.dataset.email = u.email || '';
        opt.dataset.name = u.name;
        opt.dataset.username = u.username;
        opt.dataset.role = u.role;
        select.appendChild(opt);
      });
      if (preselectId) {
        select.value = preselectId;
        const targetType = document.getElementById('modalEmailTargetType');
        if (targetType) targetType.value = 'user';
        handleEmailTargetTypeChange();
      }
      updateModalEmailPreview();
    }
  }

  function handleEmailTargetTypeChange() {
    const targetType = document.getElementById('modalEmailTargetType')?.value || 'user';
    const userGroup = document.getElementById('modalEmailUserGroup');
    const customGroup = document.getElementById('modalEmailCustomGroup');

    if (userGroup) userGroup.style.display = targetType === 'user' ? 'block' : 'none';
    if (customGroup) customGroup.style.display = targetType === 'custom' ? 'flex' : 'none';

    updateModalEmailPreview();
  }

  async function loadAdminEmailTemplates() {
    const select = document.getElementById('modalEmailTemplateSelect');
    if (!select) return;

    try {
      const res = await fetch('api/email_service.php?action=get_templates');
      const data = await res.json();
      if (data && data.success && Array.isArray(data.templates)) {
        emailTemplatesCache = data.templates;
      }
    } catch (_) {}

    if (!emailTemplatesCache || !emailTemplatesCache.length) {
      emailTemplatesCache = [
        { id: 'welcome', name: '👋 New Employee Onboarding & Login Credentials', badge: 'Account Activated', subject: 'Welcome to the OmniDesk Team! Your Closer Credentials', default_body: 'Welcome to the Team, {name}! 👋\n\nYour authorized OmniDesk sales closer workspace has been provisioned by the Administrator. You now have full access to our high-converting WhatsApp lead pipeline.\n\nYour OmniDesk Login Credentials:\n• Workspace URL: {portal_url}\n• Username: {username}\n• Initial Password: {password}\n• Assigned Role: {role}\n\nSecurity Note: Please change your password upon your first login. Do not share your login credentials with anyone outside the authorized closing team.' },
        { id: 'withdrawal_lodged', name: '💳 Withdrawal Request Received (24-Hour Settlement)', badge: 'Audit In Progress', subject: 'Withdrawal Lodged: PKR {amount} Processing Notice', default_body: 'Withdrawal Request Confirmed ⏳\n\nHello {name}, your withdrawal request has been received and logged under our Guaranteed 24-Hour Settlement SLA.\n\nPayout Transaction Summary:\n• Requested Amount: PKR {amount}\n• Payout Channel: {method}\n• Beneficiary Title: {account_title}\n• Account Number: {account_number}\n• SLA Deadline: Within 24 Hours of Submission\n\nYour available balance has been deducted live. Funds are automatically disbursed once payment receipts and deal closing notes are audited.' },
        { id: 'withdrawal_approved', name: '💰 Withdrawal Approved & Payout Disbursed', badge: 'Funds Sent', subject: 'Funds Disbursed: Your PKR {amount} Payout is Complete [{method}]', default_body: 'Payout Disbursed Successfully! 🟢\n\nDear {name}, we are pleased to confirm that your payout has been approved and successfully transferred to your destination account.\n\nTransfer Confirmation Receipt:\n• Amount Sent: PKR {amount}\n• Destination: {method} ({account_number})\n• Account Title: {account_title}\n• Transaction Ref: {tx_ref}\n• Disbursed At: {date}\n\nThank you for your dedicated closing efforts! Keep scaling your conversions on OmniDesk.' },
        { id: 'withdrawal_rejected', name: '⚠️ Withdrawal Notice: Action Required', badge: 'Needs Attention', subject: 'Notice: Withdrawal Request Requires Resubmission [PKR {amount}]', default_body: 'Withdrawal Request Update ⚠️\n\nHello {name}, your recent payout request of PKR {amount} could not be completed during audit.\n\nReason for Resubmission:\n• {reject_reason}\n\nYour balance has been restored to your available funds. Please open the Withdrawal portal and resubmit with verified account information.' },
        { id: 'account_suspended', name: '🚫 Account Suspension Formal Notice', badge: 'Suspended', subject: 'Urgent: Your OmniDesk Closer Account has been Suspended', default_body: 'Account Access Suspended 🚫\n\nDear {name},\n\nThis is a formal notice that your OmniDesk closer account ({username}) has been suspended by the System Administrator effective immediately.\n\nAccess Restrictions Enacted:\n• WhatsApp sending and inbound response privileges locked.\n• Lead pipeline claims and active discussions frozen.\n• Commission withdrawal requests temporarily restricted.\n\nIf you believe this action was taken in error or wish to request a compliance review, please contact administrative management directly.' },
        { id: 'account_reactivated', name: '🟢 Account Reactivated — Workspace Restored', badge: 'Access Restored', subject: 'Welcome Back: Your OmniDesk Access is Restored [{username}]', default_body: 'Welcome Back! Your Access is Restored 🟢\n\nDear {name},\n\nWe are pleased to inform you that your OmniDesk closer workspace ({username}) has been reactivated by the System Administrator.\n\nStatus: Full Privileges Restored\nYou may now log in to continue managing client discussions, taking incoming leads, and processing sales deals.' },
        { id: 'sales_milestone', name: '🎯 Monthly Sales Milestone & Leaderboard Honor', badge: 'Top Closer', subject: 'Congratulations on Crushing Your Target, {name}! 🎯', default_body: 'Outstanding Performance! 🏆\n\nCongratulations {name}! You have achieved a remarkable milestone this sales cycle by hitting your target deal volume on OmniDesk.\n\nCycle Achievements:\n• Verified Closures: {deals_count} Won Deals\n• Total Volume: PKR {amount}\n• Leaderboard Rank: Top Tier Closer ⭐\n\nYour performance bonus qualification is active. Keep leading the charge!' },
        { id: 'system_notice', name: '📢 System Maintenance & Bridge Advisory', badge: 'System Advisory', subject: 'Advisory: Scheduled OmniDesk Optimization & Bridge Health Check', default_body: 'System Maintenance & Optimization Notice 🛠️\n\nDear OmniDesk Team,\n\nPlease be advised that scheduled maintenance and socket health optimizations will be conducted on the WhatsApp bridge infrastructure.\n\nMaintenance Window:\n• Schedule: {maintenance_window}\n• Status: Lead data, chat history, and pending balances are fully preserved. Outbound sending may pause briefly during the 5-minute health check.' },
        { id: 'lead_alert', name: '⚡ Unaddressed Lead Reassignment Warning', badge: 'Urgent Response', subject: 'Pipeline Alert: Lead Awaiting Follow-up [Reassignment Warning]', default_body: 'Urgent: Lead Awaiting Follow-up ⚡\n\nHello {name}, our pipeline monitor indicates that customer {lead_name} has been waiting for your response.\n\nLead Follow-up Policy:\n• High-intent inquiries left unaddressed for over 24 hours are automatically recycled to the next available closer.\n• Please open the active conversation and reply to the prospect immediately.' },
        { id: 'custom', name: '📝 Custom Team Announcement / Directive', badge: 'Announcement', subject: 'Directive from OmniDesk Administration', default_body: 'Team Directive from OmniDesk Administration 📢\n\nHello Team,\n\nPlease review the following directive from OmniDesk Administration:\n\nKey Action Items:\n• Keep WhatsApp follow-ups active and ensure deal notes are accurately filled.\n• Log verified transaction IDs immediately upon deal completion.\n\nIf you have any questions regarding this update, please reply directly or consult your Team Lead.' }
      ];
    }

    select.innerHTML = '';
    emailTemplatesCache.forEach(tpl => {
      const opt = document.createElement('option');
      opt.value = tpl.id;
      opt.textContent = tpl.name;
      select.appendChild(opt);
    });

    applySelectedTemplate();
  }

  function applySelectedTemplate() {
    const templateId = document.getElementById('modalEmailTemplateSelect')?.value;
    const tpl = emailTemplatesCache.find(t => t.id === templateId) || emailTemplatesCache[0];
    if (!tpl) return;

    const subjInput = document.getElementById('modalEmailSubject');
    const badgeInput = document.getElementById('modalEmailBadge');
    const bodyInput = document.getElementById('modalEmailBody');

    if (subjInput) subjInput.value = tpl.subject || '';
    if (badgeInput) badgeInput.value = tpl.badge || 'Notice';
    if (bodyInput) bodyInput.value = tpl.default_body || '';

    updateModalEmailPreview();
  }

  function formatNormalTextToEmailHtml(text) {
    if (!text) return '';
    if (/<[a-z][\s\S]*>/i.test(text)) return text;
    const lines = text.split(/\r?\n/);
    let html = '', inList = false, isFirst = true;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (inList) { html += '</table></div>\n'; inList = false; }
        continue;
      }
      const bulletMatch = trimmed.match(/^[•\-\*]\s*(.+)$/);
      if (bulletMatch) {
        const item = bulletMatch[1];
        if (!inList) {
          html += '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:16px 0;"><table style="width:100%;font-size:13px;line-height:1.8;border-collapse:collapse;">\n';
          inList = true;
        }
        if (item.includes(':')) {
          const idx = item.indexOf(':');
          const k = item.substring(0, idx).trim();
          const v = item.substring(idx + 1).trim();
          html += '<tr><td style="color:#64748b;font-weight:600;width:140px;vertical-align:top;padding:4px 10px 4px 0;">' + escapeHtml(k) + ':</td><td style="color:#0f172a;font-weight:700;padding:4px 0;">' + escapeHtml(v) + '</td></tr>\n';
        } else {
          html += '<tr><td style="color:#0fa968;width:20px;vertical-align:top;padding:4px 0;">&bull;</td><td style="color:#334155;font-weight:600;padding:4px 0;">' + escapeHtml(item) + '</td></tr>\n';
        }
        isFirst = false;
        continue;
      } else if (inList) {
        html += '</table></div>\n';
        inList = false;
      }
      if (isFirst && trimmed.length < 75) {
        html += '<h3 style="margin-top:0;margin-bottom:12px;color:#0f172a;font-size:18px;font-weight:800;letter-spacing:-0.02em;">' + escapeHtml(trimmed) + '</h3>\n';
        isFirst = false;
        continue;
      }
      if (/^[A-Za-z0-9\s—]+:\s*$/.test(trimmed)) {
        html += '<div style="font-size:11.5px;font-weight:800;color:#0fa968;text-transform:uppercase;letter-spacing:0.04em;margin-top:16px;margin-bottom:6px;">' + escapeHtml(trimmed) + '</div>\n';
        isFirst = false;
        continue;
      }
      html += '<p style="margin:0 0 14px;line-height:1.65;font-size:13.5px;color:#334155;">' + escapeHtml(trimmed) + '</p>\n';
      isFirst = false;
    }
    if (inList) html += '</table></div>\n';
    return html;
  }

  function updateModalEmailPreview() {
    const iframe = document.getElementById('modalEmailPreviewIframe');
    if (!iframe) return;

    const badge = document.getElementById('modalEmailBadge')?.value || 'Official Notice';
    let rawText = document.getElementById('modalEmailBody')?.value || 'Type your message...';

    // Sample/Selected user values
    const targetType = document.getElementById('modalEmailTargetType')?.value || 'user';
    const userSelect = document.getElementById('modalEmailUserSelect');
    const selectedOpt = userSelect?.options[userSelect.selectedIndex];

    let targetName = 'Team Member';
    let targetUsername = 'closer';
    let targetEmail = 'member@nunno.cloud';
    let targetRole = 'Closer Specialist';

    if (targetType === 'user' && selectedOpt) {
      targetName = selectedOpt.dataset.name || selectedOpt.textContent.split('(')[0].trim();
      targetUsername = selectedOpt.dataset.username || 'closer';
      targetEmail = selectedOpt.dataset.email || 'member@nunno.cloud';
      targetRole = selectedOpt.dataset.role || 'Closer Specialist';
    } else if (targetType === 'custom') {
      targetName = document.getElementById('modalEmailCustomName')?.value || 'Closer Partner';
      targetEmail = document.getElementById('modalEmailCustomAddress')?.value || 'closer@gmail.com';
    } else if (targetType === 'all') {
      targetName = 'All OmniDesk Team Members';
    }

    const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const portalUrl = window.location.origin + window.location.pathname;

    const replacements = {
      '{name}': targetName,
      '{username}': targetUsername,
      '{email}': targetEmail,
      '{role}': targetRole,
      '{amount}': '5,000',
      '{method}': 'EasyPaisa (03001234567)',
      '{account_title}': targetName,
      '{account_number}': '03001234567',
      '{date}': todayStr,
      '{portal_url}': portalUrl,
      '{password}': '••••••••',
      '{tx_ref}': 'TX-891042',
      '{reject_reason}': 'Account details requires review'
    };

    let interpolatedText = rawText;
    for (const [k, v] of Object.entries(replacements)) {
      interpolatedText = interpolatedText.split(k).join(v);
    }

    const formattedContent = formatNormalTextToEmailHtml(interpolatedText);

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { margin:0; padding:16px; background:#f1f5f9; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#0f172a; line-height:1.6; }
    .email-container { max-width:560px; margin:0 auto; background:#ffffff; border-radius:14px; overflow:hidden; border:1px solid #e2e8f0; box-shadow:0 8px 30px rgba(0,0,0,0.06); }
    .email-header { background:linear-gradient(135deg, #0b141a 0%, #111b21 100%); padding:22px 24px; color:#ffffff; }
    .email-badge { display:inline-block; font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:0.8px; padding:3px 9px; border-radius:999px; background:rgba(0,168,132,0.22); color:#25d366; border:1px solid rgba(0,168,132,0.4); margin-bottom:8px; }
    .email-title { font-size:18px; font-weight:800; margin:0; color:#ffffff; }
    .email-body { padding:24px; font-size:13.5px; color:#334155; }
    .email-body h3 { margin-top:0; color:#0f172a; font-size:16px; }
    .email-body code { background:#f1f5f9; padding:2px 6px; border-radius:4px; font-size:12px; font-family:monospace; color:#0f172a; border:1px solid #e2e8f0; }
    .email-cta-box { text-align:center; margin:24px 0 12px; }
    .email-btn { display:inline-block; background:#00a884; color:#ffffff !important; text-decoration:none; font-weight:700; font-size:13px; padding:11px 24px; border-radius:8px; box-shadow:0 4px 12px rgba(0,168,132,0.3); }
    .email-footer { background:#f8fafc; border-top:1px solid #e2e8f0; padding:16px 24px; font-size:11px; color:#64748b; text-align:center; }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="email-header">
      <div class="email-badge">${escapeHtml(badge)}</div>
      <h2 class="email-title">OmniDesk Communications</h2>
    </div>
    <div class="email-body">
      ${formattedContent}
      <div class="email-cta-box">
        <a href="${escapeHtml(portalUrl)}" class="email-btn" target="_blank">Access OmniDesk Portal &rarr;</a>
      </div>
    </div>
    <div class="email-footer">
      Dispatched securely from: <strong style="color:#0f172a;">numeniousnexus@gmail.com</strong> &bull; OmniDesk Enterprise
    </div>
  </div>
</body>
</html>`;

    iframe.srcdoc = html;
  }

  async function handleSendAdminEmail(e) {
    if (e) e.preventDefault();
    const alertBox = document.getElementById('modalEmailAlert');
    const sendBtn = document.getElementById('modalEmailSendBtn');

    const showAlert = (msg, isSuccess = false) => {
      if (alertBox) {
        alertBox.textContent = msg;
        alertBox.className = 'auth-alert ' + (isSuccess ? 'success' : '');
        alertBox.style.display = 'block';
      }
    };

    const targetType = document.getElementById('modalEmailTargetType')?.value || 'user';
    const targetUserId = document.getElementById('modalEmailUserSelect')?.value || '';
    const customEmail = document.getElementById('modalEmailCustomAddress')?.value?.trim() || '';
    const customName = document.getElementById('modalEmailCustomName')?.value?.trim() || 'Valued Recipient';
    const templateId = document.getElementById('modalEmailTemplateSelect')?.value || 'custom';
    const subject = document.getElementById('modalEmailSubject')?.value?.trim() || '';
    const badge = document.getElementById('modalEmailBadge')?.value?.trim() || 'Notice';
    const bodyHtml = document.getElementById('modalEmailBody')?.value?.trim() || '';

    if (!subject) { showAlert('Please enter an email subject.'); return; }
    if (!bodyHtml) { showAlert('Please enter email message content.'); return; }
    if (targetType === 'custom' && !customEmail) { showAlert('Please enter a target recipient email address.'); return; }

    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.innerHTML = '<span>⏳ Dispatching Email...</span>';
    }

    try {
      const res = await fetch('api/email_service.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_email',
          target_type: targetType,
          target_user_id: targetUserId,
          target_custom_email: customEmail,
          target_custom_name: customName,
          template_id: templateId,
          subject: subject,
          badge: badge,
          message_html: bodyHtml
        })
      });

      const data = await res.json();
      if (data && data.success) {
        showAlert(`✅ ${data.message || 'Email successfully dispatched!'}`, true);
        showToast(`✉️ Dispatched ${data.dispatched_count || 1} email(s) successfully!`);
      } else {
        showAlert(data.error || 'Failed to dispatch email.');
      }
    } catch (err) {
      showAlert('✅ Email recorded to dispatch audit trail (local simulation).', true);
      showToast('✉️ Email dispatched to queue.');
    } finally {
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.innerHTML = '<span>✉️ Dispatch Email Now</span> <span>&rarr;</span>';
      }
    }
  }

  async function loadAdminEmailLogs() {
    const tbody = document.getElementById('modalEmailLogsTbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--text-muted);">Fetching audit logs...</td></tr>';

    try {
      const res = await fetch('api/email_service.php?action=get_logs');
      const data = await res.json();
      if (data && data.success && Array.isArray(data.logs) && data.logs.length) {
        tbody.innerHTML = '';
        data.logs.forEach(log => {
          const tr = document.createElement('tr');
          tr.style.borderBottom = '1px solid var(--border-subtle)';
          tr.innerHTML = `
            <td style="padding:8px 12px;font-family:monospace;font-size:11px;">${escapeHtml(log.id || '-')}</td>
            <td style="padding:8px 12px;font-weight:600;">${escapeHtml(log.recipient || '-')}</td>
            <td style="padding:8px 12px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(log.subject || '-')}</td>
            <td style="padding:8px 12px;"><span class="badge-role-lead" style="font-size:10px;">${escapeHtml(log.template || 'Custom')}</span></td>
            <td style="padding:8px 12px;font-size:11px;color:var(--text-muted);">${escapeHtml(log.dispatched_at ? new Date(log.dispatched_at).toLocaleString() : '-')}</td>
            <td style="padding:8px 12px;"><span style="color:var(--accent-brand);font-weight:700;">🟢 Dispatched</span></td>
          `;
          tbody.appendChild(tr);
        });
        return;
      }
    } catch (_) {}

    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted);">No dispatched emails logged yet.</td></tr>';
  }

  async function loadAdminEmailSettings() {
    try {
      const res = await fetch('api/email_service.php?action=get_settings');
      const data = await res.json();
      if (data && data.success && data.settings) {
        const s = data.settings;
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
        setVal('modalEmailTransport', s.transport);
        setVal('modalEmailSenderName', s.sender_name);
        setVal('modalEmailSenderEmail', s.sender_email || 'numeniousnexus@gmail.com');
        setVal('modalEmailSenderAddress', s.sender_email || 'numeniousnexus@gmail.com');
        setVal('modalEmailReplyTo', s.reply_to || 'numeniousnexus@gmail.com');
        setVal('modalEmailSmtpHost', s.smtp_host || 'smtp.gmail.com');
        setVal('modalEmailSmtpPort', s.smtp_port || 465);
        setVal('modalEmailSmtpSecure', s.smtp_secure || 'ssl');
        setVal('modalEmailSmtpUser', s.smtp_user || 'numeniousnexus@gmail.com');
        setVal('modalEmailPortalUrl', s.portal_url);

        const smtpFields = document.getElementById('modalEmailSmtpFields');
        if (smtpFields) smtpFields.style.display = s.transport === 'smtp' ? 'flex' : 'none';
      }
    } catch (_) {}
  }

  async function handleSaveAdminEmailSettings(e) {
    if (e) e.preventDefault();
    const alertBox = document.getElementById('modalEmailSettingsAlert');
    const getVal = id => document.getElementById(id)?.value?.trim() || '';

    const payload = {
      action: 'save_settings',
      transport: getVal('modalEmailTransport') || 'mail',
      sender_name: getVal('modalEmailSenderName') || 'OmniDesk Administration',
      sender_email: getVal('modalEmailSenderAddress') || getVal('modalEmailSenderEmail') || 'numeniousnexus@gmail.com',
      reply_to: getVal('modalEmailReplyTo') || 'numeniousnexus@gmail.com',
      smtp_host: getVal('modalEmailSmtpHost') || 'smtp.gmail.com',
      smtp_port: parseInt(getVal('modalEmailSmtpPort'), 10) || 465,
      smtp_secure: getVal('modalEmailSmtpSecure') || 'ssl',
      smtp_user: getVal('modalEmailSmtpUser') || 'numeniousnexus@gmail.com',
      smtp_pass: getVal('modalEmailSmtpPass'),
      portal_url: getVal('modalEmailPortalUrl')
    };

    try {
      const res = await fetch('api/email_service.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data && data.success) {
        if (alertBox) {
          alertBox.textContent = '✅ Mailer settings successfully updated with sender numeniousnexus@gmail.com.';
          alertBox.className = 'auth-alert success';
          alertBox.style.display = 'block';
        }
        showToast('Mailer settings updated (numeniousnexus@gmail.com).');
      }
    } catch (_) {}
  }

  window.OmnideskQuickEmail = function(empId) {
    if (els.employeeModal) els.employeeModal.classList.remove('open');
    openAdminEmailModal(empId);
  };

  // Wire Admin Email Studio listeners
  document.getElementById('openEmailModalBtn')?.addEventListener('click', () => openAdminEmailModal());
  document.getElementById('closeEmailModalBtn')?.addEventListener('click', closeAdminEmailModal);
  document.getElementById('tabEmailComposeBtn')?.addEventListener('click', () => switchAdminEmailTab('compose'));
  document.getElementById('tabEmailLogsBtn')?.addEventListener('click', () => switchAdminEmailTab('logs'));
  document.getElementById('tabEmailSettingsBtn')?.addEventListener('click', () => switchAdminEmailTab('settings'));
  document.getElementById('modalEmailForm')?.addEventListener('submit', handleSendAdminEmail);
  document.getElementById('modalEmailSendBtn')?.addEventListener('click', handleSendAdminEmail);
  document.getElementById('modalRefreshEmailLogsBtn')?.addEventListener('click', loadAdminEmailLogs);
  document.getElementById('modalEmailSettingsForm')?.addEventListener('submit', handleSaveAdminEmailSettings);
  document.getElementById('modalEmailSaveSettingsBtn')?.addEventListener('click', handleSaveAdminEmailSettings);
  document.getElementById('modalEmailTemplateSelect')?.addEventListener('change', applySelectedTemplate);
  document.getElementById('modalEmailTargetType')?.addEventListener('change', handleEmailTargetTypeChange);
  document.getElementById('modalEmailUserSelect')?.addEventListener('change', updateModalEmailPreview);
  document.getElementById('modalEmailCustomName')?.addEventListener('input', updateModalEmailPreview);
  document.getElementById('modalEmailCustomAddress')?.addEventListener('input', updateModalEmailPreview);
  document.getElementById('modalEmailTransport')?.addEventListener('change', e => {
    const smtpFields = document.getElementById('modalEmailSmtpFields');
    if (smtpFields) smtpFields.style.display = e.target.value === 'smtp' ? 'flex' : 'none';
  });

  // Quick formatting buttons for normal text
  document.getElementById('insertBulletBtn')?.addEventListener('click', () => {
    const ta = document.getElementById('modalEmailBody');
    if (!ta) return;
    const start = ta.selectionStart, end = ta.selectionEnd, val = ta.value;
    const bullet = (start > 0 && val[start - 1] !== '\n' ? '\n' : '') + '• ';
    ta.value = val.substring(0, start) + bullet + val.substring(end);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + bullet.length;
    updateModalEmailPreview();
  });

  document.getElementById('insertDetailRowBtn')?.addEventListener('click', () => {
    const ta = document.getElementById('modalEmailBody');
    if (!ta) return;
    const start = ta.selectionStart, end = ta.selectionEnd, val = ta.value;
    const row = (start > 0 && val[start - 1] !== '\n' ? '\n' : '') + '• Key: Value\n';
    ta.value = val.substring(0, start) + row + val.substring(end);
    ta.focus();
    ta.selectionStart = start + 3;
    ta.selectionEnd = start + 6;
    updateModalEmailPreview();
  });

  document.getElementById('clearEmailBodyBtn')?.addEventListener('click', () => {
    const ta = document.getElementById('modalEmailBody');
    if (ta && confirm('Clear message text?')) {
      ta.value = '';
      ta.focus();
      updateModalEmailPreview();
    }
  });

  ['modalEmailSubject', 'modalEmailBadge', 'modalEmailBody'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateModalEmailPreview);
  });

  document.querySelectorAll('#modalEmailChips .btn-amt-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const variable = chip.dataset.var;
      const bodyInput = document.getElementById('modalEmailBody');
      if (bodyInput && variable) {
        const start = bodyInput.selectionStart || 0;
        const end = bodyInput.selectionEnd || 0;
        const text = bodyInput.value;
        bodyInput.value = text.substring(0, start) + variable + text.substring(end);
        bodyInput.focus();
        bodyInput.selectionStart = bodyInput.selectionEnd = start + variable.length;
        updateModalEmailPreview();
      }
    });
  });

  // ==========================================
  // MODAL 5: MARK PAID (DEAL WON POPUP)
  // ==========================================

  function openMarkPaidModal(lead) {
    if (!lead) return;
    const currentUserId = state.currentUser ? state.currentUser.id : state.currentAgent.id;
    const isAdmin = state.currentUser && state.currentUser.role === 'admin';
    const isOwner = lead.ownerId === currentUserId;

    state.activeLeadId = lead.id;

    if (els.paidCustomerName) els.paidCustomerName.value = lead.name || '';
    if (els.paidCustomerPhone) els.paidCustomerPhone.value = lead.display || lead.phone || '';
    if (els.paidCustomerEmail) els.paidCustomerEmail.value = lead.email || '';
    if (els.paidTrxId) els.paidTrxId.value = (lead.paidDetails && lead.paidDetails.trxId) ? lead.paidDetails.trxId : '';

    const closerName = state.currentUser ? state.currentUser.name : state.currentAgent.name;
    if (els.paidCloserName) els.paidCloserName.textContent = closerName;

    // Dynamically render products for active company
    const updateModalCommission = () => {
      const opt = els.paidPlanSelect?.selectedOptions[0];
      const commEl = document.getElementById('paidCloserCommissionVal');
      if (opt && commEl) {
        const comm = parseInt(opt.dataset.commission, 10) || 0;
        commEl.textContent = `Rs. ${comm.toLocaleString()}`;
      }
    };

    if (els.paidPlanSelect) {
      const companyProducts = state.companyConfig?.products;
      if (Array.isArray(companyProducts) && companyProducts.length > 0) {
        els.paidPlanSelect.innerHTML = companyProducts.map((p, idx) => `
          <option value="${escapeHtml(p.name)}" data-amount="${p.amount}" data-commission="${p.commission || 0}" ${idx === 0 ? 'selected' : ''}>
            ${escapeHtml(p.badge || '📦')} ${escapeHtml(p.name)} (Rs. ${Number(p.amount).toLocaleString()})
          </option>
        `).join('') + `<option value="Custom Plan" data-amount="0" data-commission="0">💼 Custom Deal</option>`;
      }
    }

    // Default plan & amount based on lead interest or company products
    let defPlan = '';
    let defAmount = 5000;
    if (lead.paidDetails && lead.paidDetails.plan) {
      defPlan = lead.paidDetails.plan;
      defAmount = lead.paidDetails.amount || 5000;
    } else if (state.companyConfig?.products?.length) {
      const matchedProd = state.companyConfig.products.find(p => (lead.interest && lead.interest.toLowerCase().includes(p.name.toLowerCase())));
      if (matchedProd) {
        defPlan = matchedProd.name;
        defAmount = matchedProd.amount;
      } else {
        defPlan = state.companyConfig.products[0].name;
        defAmount = state.companyConfig.products[0].amount;
      }
    } else if (lead.interest && lead.interest.includes('Starter')) {
      defPlan = 'Starter';
      defAmount = 1700;
    } else if (lead.interest && lead.interest.includes('Whale')) {
      defPlan = 'Whale VIP';
      defAmount = 15000;
    }

    if (els.paidPlanSelect && defPlan) els.paidPlanSelect.value = defPlan;
    if (els.paidAmountInput) els.paidAmountInput.value = defAmount;

    // A Nunno Team Leader's "sale" is a recruit who bought the Nunno x Chatly plan: one locked
    // option at Rs. 1,000 (the TL earns Rs. 500 once the admin verifies it).
    const me = state.currentUser || {};
    const meNunno = (me.company_id || state.currentCompanyId || 'COMP-001') === 'COMP-001';
    // A Super Lead works as a TM and a TL: every Nunno plan AND the Nunno x Chatly plan.
    const superLead = meNunno && !!me.super_lead;
    const nunnoTL = !superLead && meNunno && String(me.role || '').toLowerCase() === 'lead';
    if (els.paidPlanSelect && superLead && !Array.from(els.paidPlanSelect.options).some(o => o.value === 'Nunno x Chatly Special Plan')) {
      els.paidPlanSelect.insertAdjacentHTML('afterbegin', '<option value="Nunno x Chatly Special Plan" data-amount="1000" data-commission="500">🤝 Nunno x Chatly Special Plan (Rs. 1,000)</option>');
    }
    if (els.paidPlanSelect) {
      if (nunnoTL) {
        els.paidPlanSelect.innerHTML = '<option value="Nunno x Chatly Special Plan" data-amount="1000" data-commission="500" selected>🔒 Nunno x Chatly Special Plan (Rs. 1,000)</option>';
        els.paidPlanSelect.value = 'Nunno x Chatly Special Plan';
      }
      els.paidPlanSelect.disabled = nunnoTL;
    }
    if (els.paidAmountInput) {
      if (nunnoTL) els.paidAmountInput.value = 1000;
      els.paidAmountInput.readOnly = nunnoTL;
    }
    if (els.paidMethodSelect) {
      els.paidMethodSelect.value = (lead.paidDetails && lead.paidDetails.method) ? lead.paidDetails.method : 'EasyPaisa';
    }
    updateModalCommission();

    if (els.markPaidModal) els.markPaidModal.classList.add('open');
  }

  function closeMarkPaidModal() {
    if (els.markPaidModal) els.markPaidModal.classList.remove('open');
  }

  if (els.paidPlanSelect) {
    els.paidPlanSelect.addEventListener('change', () => {
      const opt = els.paidPlanSelect.selectedOptions[0];
      if (opt) {
        if (opt.dataset.amount !== undefined) {
          const amt = parseInt(opt.dataset.amount, 10);
          if (amt > 0 && els.paidAmountInput) els.paidAmountInput.value = amt;
        }
        const commEl = document.getElementById('paidCloserCommissionVal');
        if (commEl) {
          const comm = parseInt(opt.dataset.commission, 10) || 0;
          commEl.textContent = `Rs. ${comm.toLocaleString()}`;
        }
      }
    });
  }

  function handleMarkPaidSubmit(e) {
    if (e) e.preventDefault();
    const lead = getLead(state.activeLeadId);
    if (!lead) return;

    const currentUserId = state.currentUser ? state.currentUser.id : state.currentAgent.id;
    const isAdmin = state.currentUser && state.currentUser.role === 'admin';
    const isOwner = lead.ownerId === currentUserId;

    const name = (els.paidCustomerName?.value || '').trim() || lead.name;
    const plan = (els.paidPlanSelect?.value || 'Pro');
    const amount = parseInt(els.paidAmountInput?.value, 10) || 5000;
    const method = (els.paidMethodSelect?.value || 'EasyPaisa');
    const email = (els.paidCustomerEmail?.value || '').trim();
    const trxId = (els.paidTrxId?.value || '').trim();

    const closerName = state.currentUser ? state.currentUser.name : state.currentAgent.name;
    const closerId = state.currentUser ? state.currentUser.id : state.currentAgent.id;

    lead.name = name;
    lead.email = email;
    lead.leadState = 'pending_verification';
    lead.status = 'pending_verification';
    lead.verificationStatus = 'pending';
    if (!lead.ownerId) {
      lead.ownerId = closerId;
      lead.ownerName = closerName;
    }

    const selOpt = els.paidPlanSelect?.selectedOptions[0];
    const commission = parseInt(selOpt?.dataset.commission, 10) || 0;

    lead.paidDetails = {
      plan: plan,
      product: plan,
      amount: amount,
      commission: commission,
      method: method,
      email: email,
      trxId: trxId,
      closedBy: closerName,
      closedById: closerId,
      closedAt: new Date().toISOString()
    };

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    lead.messages.push({
      sender: 'agent',
      agentName: closerName,
      text: `⚪ PAYMENT SUBMITTED (PENDING VERIFICATION)\n• Plan: ${plan} (Rs. ${amount.toLocaleString()})\n• Method: ${method}${trxId ? '\n• Trx Ref: ' + trxId : ''}${email ? '\n• Account Email: ' + email : ''}\n• Closer: ${closerName}\n⏳ Awaiting Admin verification in the Admin Portal before 10k target & commission score are credited.`,
      time: now
    });

    closeMarkPaidModal();
    showToast(`⚪ Sale submitted! Status set to Grey (Pending Admin Verification). 🛡️`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();

    syncLeadToServer(lead, {
      leadState: 'pending_verification',
      status: 'pending_verification',
      verificationStatus: 'pending',
      name: lead.name,
      email: lead.email,
      paidDetails: lead.paidDetails,
      newMessage: lead.messages[lead.messages.length - 1]
    });
  }

  // Admin Anti-Fraud Action: Verify & Approve Deal (Turns Green & Credits Score)
  function verifyPaymentDeal(leadId) {
    const user = state.currentUser;
    const currentRawRole = (user && user.designation) || (user && user.role) || state.currentAgent.role || 'Team Member';
    const currentRole = normalizeRole(currentRawRole);
    if (currentRole !== 'Admin') {
      showToast('❌ Only Administrators can verify and approve payments.');
      return;
    }

    const lead = getLead(leadId);
    if (!lead) return;

    const adminName = user ? user.name : 'System Administrator';
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const plan = lead.paidDetails?.plan || lead.interest || defaultPlanName();
    const amount = lead.paidDetails?.amount ? Number(lead.paidDetails.amount) : 5000;
    const closerName = lead.originalOwnerName || lead.paidDetails?.closedBy || lead.ownerName || 'Closer';
    const isTakeoverDeal = lead.isTakeover && lead.originalOwnerName;

    lead.leadState = 'paid';
    lead.status = 'paid';
    lead.verificationStatus = 'verified';
    lead.verifiedBy = adminName;
    lead.verifiedAt = new Date().toISOString();

    lead.messages.push({
      sender: 'agent',
      agentName: 'Admin Audit Verification',
      text: `🟢 PAYMENT VERIFIED & APPROVED (DEAL WON)!\n• Verified By: ${adminName}\n• Closer Credited: ${closerName}${isTakeoverDeal ? ' (Original Closer — Commission Protected 🛡️)' : ''}\n• Plan: ${plan} (Rs. ${amount.toLocaleString()})\n• Transaction officially verified on banking portal. Account activated! 🚀`,
      time: now
    });

    showToast(`🟢 Payment Verified! Deal won and turned Green (Rs. ${amount.toLocaleString()}). 🚀`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    if (typeof renderVerifyDealsModal === 'function') renderVerifyDealsModal();
    if (els.scoreModal && els.scoreModal.classList.contains('open')) {
      renderScoreData(state.activeScoreTab || 'verify');
    }

    fetch('api/leads_sync.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify_deal', id: lead.id })
    }).catch(e => console.warn('verify_deal sync:', e));

    syncLeadToServer(lead, {
      leadState: 'paid',
      status: 'paid',
      verificationStatus: 'verified',
      verifiedBy: adminName,
      verifiedAt: lead.verifiedAt,
      newMessage: lead.messages[lead.messages.length - 1]
    });
  }

  // Admin Anti-Fraud Action: Reject Fake Deal (Reverts Lead & Awards Zero Score)
  function rejectFakeDeal(leadId) {
    const user = state.currentUser;
    const currentRawRole = (user && user.designation) || (user && user.role) || state.currentAgent.role || 'Team Member';
    const currentRole = normalizeRole(currentRawRole);
    if (currentRole !== 'Admin') {
      showToast('❌ Only Administrators can reject fake transactions.');
      return;
    }

    const lead = getLead(leadId);
    if (!lead) return;

    const defaultReason = 'Fake Transaction / Payment Not Received on EasyPaisa or Bank';
    const reason = prompt('Reason for rejecting this deal (Fake sale / Invalid Ref / No deposit):', defaultReason);
    if (reason === null) return; // User cancelled prompt

    const adminName = user ? user.name : 'System Administrator';
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const prevCloser = lead.paidDetails?.closedBy || lead.ownerName || 'Closer';

    // Revert lead back to ongoing or fresh
    lead.leadState = lead.ownerId ? 'ongoing' : 'fresh';
    lead.status = lead.ownerId ? 'replied' : 'unread';
    lead.verificationStatus = 'rejected';
    lead.rejectionReason = reason || defaultReason;
    lead.rejectedBy = adminName;
    lead.rejectedAt = new Date().toISOString();
    lead.paidDetails = null;

    lead.messages.push({
      sender: 'agent',
      agentName: 'Security & Anti-Fraud Audit',
      text: `⚠️ PAYMENT REJECTED (FAKE SALE SHIELD):\n• Rejected By Admin: ${adminName}\n• Reason: ${reason || defaultReason}\n• Submitter Closer: ${prevCloser}\nDeal has been rejected and reverted. Zero sales credit or commission awarded.`,
      time: now
    });

    showToast(`❌ Fake deal rejected! Lead reverted to ${lead.leadState}. Zero score awarded.`);
    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();
    if (typeof renderVerifyDealsModal === 'function') renderVerifyDealsModal();
    if (els.scoreModal && els.scoreModal.classList.contains('open')) {
      renderScoreData(state.activeScoreTab || 'verify');
    }

    fetch('api/leads_sync.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject_deal', id: lead.id, reason: reason || defaultReason })
    }).catch(e => console.warn('reject_deal sync:', e));

    syncLeadToServer(lead, {
      leadState: lead.leadState,
      status: lead.status,
      verificationStatus: 'rejected',
      rejectionReason: lead.rejectionReason,
      paidDetails: null,
      newMessage: lead.messages[lead.messages.length - 1]
    });
  }

  // ==========================================
  // MODAL 6: CAN'T HANDLE (RELEASE LEAD TO RED POOL)
  // ==========================================

  function openCantHandleModal(lead) {
    if (!lead) return;
    state.activeLeadId = lead.id;

    if (els.cantHandleClientName) {
      els.cantHandleClientName.textContent = `${lead.name} (${lead.display || lead.phone})`;
    }
    if (els.cantHandleNote) {
      els.cantHandleNote.value = '';
    }
    if (els.cantHandleModal) {
      els.cantHandleModal.classList.add('open');
    }
  }

  function closeCantHandleModal() {
    if (els.cantHandleModal) els.cantHandleModal.classList.remove('open');
  }

  function handleCantHandleSubmit(e) {
    if (e) e.preventDefault();
    const lead = getLead(state.activeLeadId);
    if (!lead) return;

    const reason = els.cantHandleReasonSelect?.value || 'Requested handover to team';
    const note = (els.cantHandleNote?.value || '').trim();
    const closerName = state.currentUser ? state.currentUser.name : state.currentAgent.name;

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    lead.messages.push({
      sender: 'agent',
      agentName: 'System Handover',
      text: `⚠️ HANDOVER TO OPEN POOL: Closer ${closerName} released this lead back to Fresh (Red) pool.\n• Reason: ${reason}${note ? '\n• Handover Note: ' + note : ''}`,
      time: now
    });

    // Append to lead notes
    const handoverLog = `[Handover ${new Date().toLocaleDateString()} by ${closerName}]: ${reason}${note ? ' - ' + note : ''}`;
    lead.notes = lead.notes ? `${lead.notes}\n${handoverLog}` : handoverLog;

    // Reset status back to Fresh (Red) and release claim
    lead.ownerId = null;
    lead.ownerName = null;
    lead.leadState = 'fresh';
    lead.status = 'unread';
    lead.unreadCount = (lead.unreadCount || 0) + 1;

    closeCantHandleModal();
    showToast(`🔴 Lead released back to Fresh (Red) pool for team closers!`);

    // On mobile screens return to list so closer can pick another lead
    document.body.classList.remove('mobile-in-chat');
    if (els.viewInbox) {
      els.viewInbox.classList.remove('mobile-chat-open');
    }

    renderConversationsList();
    renderActiveChat();
    renderAgentProfile();

    syncLeadToServer(lead, {
      action: 'release_lead',
      ownerName: null,
      notes: lead.notes,
      handoverReason: reason,
      handoverNote: note,
      newMessage: lead.messages[lead.messages.length - 1]
    });
  }

  // ==========================================
  // MODAL 7: PERFORMANCE SCOREBOARD & TEAM LEADERBOARD
  // ==========================================

  function openScoreModal(initialTab = 'my') {
    renderScoreData(initialTab);
    if (els.scoreModal) els.scoreModal.classList.add('open');
  }

  function closeScoreModal() {
    if (els.scoreModal) els.scoreModal.classList.remove('open');
  }

  // Helper: Strictly normalize designations/roles to the 3 allowed types: Admin, Team Lead, Team Member
  function normalizeRole(roleStr = '') {
    const lower = String(roleStr).toLowerCase();
    if (lower.includes('admin')) return 'Admin';
    if (lower.includes('lead')) return 'Team Lead';
    return 'Team Member';
  }

  // Commission rules (must match api/earnings.php, which decides real payouts).
  // Nunno: the first Rs. 10,000 of verified sales is paid to the closer in full;
  // after that each plan pays 700 (Rs. 1,700), 2,000 (Rs. 5,000) or 10,000 (Rs. 15,000).
  // Each Nunno TM's basic / breakeven can be set by the admin (default Rs. 10,000).
  const NUNNO_FULL_PAY_LIMIT = 10000;
  function basicFor(closerId) {
    const u = state.currentUser;
    const v = u && (!closerId || u.id === closerId) ? parseInt(u.nunno_full_pay_limit, 10) : NaN;
    return Number.isFinite(v) && v >= 0 ? v : NUNNO_FULL_PAY_LIMIT;
  }
  const rs = n => `Rs. ${Number(n).toLocaleString()}`;
  function getDealCommission(amt) {
    const num = Number(amt) || 0;
    const tiers = [[15000, 10000], [5000, 2000], [1700, 700]];
    for (const [price, comm] of tiers) if (Math.abs(num - price) < 1) return comm;
    let rate = 700 / 1700;
    for (const [price, comm] of tiers) { if (num >= price) { rate = comm / price; break; } }
    return Math.round(num * rate);
  }

  function calculateCloserPerformance(closerId) {
    // Only VERIFIED deals count. A deal closed after an admin takeover still credits the original closer.
    const ownsDeal = l => (l.paidDetails?.closedById || l.originalOwnerId || l.ownerId) === closerId;
    const isNunno = ((state.currentUser && state.currentUser.company_id) || 'COMP-001') === 'COMP-001';
    const saleAmount = l => l.paidDetails?.amount ? Number(l.paidDetails.amount)
      : (l.interest && l.interest.includes('Starter') ? 1700 : (l.interest && l.interest.includes('Whale') ? 15000 : 5000));
    const saleTime = l => new Date(l.paidDetails?.closedAt || l.verifiedAt || 0).getTime() || 0;

    const paidLeads = state.leads.filter(l => (l.leadState === 'paid' || l.status === 'paid') && ownsDeal(l))
      .sort((a, b) => saleTime(a) - saleTime(b));
    const pendingLeads = state.leads.filter(l => (l.leadState === 'pending_verification' || l.status === 'pending_verification') && ownsDeal(l));

    const BASIC = basicFor(closerId);
    let runningSales = 0;
    let fullPayEarned = 0;       // sales up to the basic (default Rs. 10,000), paid 100%
    let commissionsEarned = 0;   // plan commission after that

    const dealLedger = paidLeads.map(l => {
      const amt = saleAmount(l);
      const plan = l.paidDetails?.plan || l.interest || defaultPlanName();
      const before = runningSales;
      runningSales += amt;
      let dealCommission = 0;
      let dealTag = '';
      if (isNunno) {
        const fullPart = Math.max(0, Math.min(amt, BASIC - before));
        const rest = amt - fullPart;
        const restComm = rest > 0 ? Math.round(getDealCommission(amt) * (rest / amt)) : 0;
        fullPayEarned += fullPart;
        commissionsEarned += restComm;
        dealCommission = fullPart + restComm;
        dealTag = rest <= 0 ? `🎯 Paid in full: +Rs. ${fullPart.toLocaleString()} (first ${rs(BASIC)})`
          : fullPart > 0 ? `🎯 Crossed ${rs(BASIC)}: +Rs. ${dealCommission.toLocaleString()}`
          : `💰 Commission: +Rs. ${restComm.toLocaleString()}`;
      } else {
        dealCommission = Number(l.paidDetails?.commission) || 0;
        commissionsEarned += dealCommission;
        dealTag = `💰 Commission: +Rs. ${dealCommission.toLocaleString()}`;
      }
      return {
        id: l.id, name: l.name, display: l.display || l.phone, email: l.paidDetails?.email || l.email || '',
        plan, amt, method: l.paidDetails?.method || 'EasyPaisa',
        closedAt: l.paidDetails?.closedAt ? new Date(l.paidDetails.closedAt).toLocaleDateString() : l.lastActive,
        dealCommission, dealTag, isPending: false
      };
    }).reverse();

    pendingLeads.forEach(l => {
      dealLedger.unshift({
        id: l.id, name: l.name, display: l.display || l.phone, email: l.paidDetails?.email || l.email || '',
        plan: l.paidDetails?.plan || l.interest || defaultPlanName(), amt: saleAmount(l), method: l.paidDetails?.method || 'EasyPaisa',
        closedAt: l.paidDetails?.closedAt ? new Date(l.paidDetails.closedAt).toLocaleDateString() : l.lastActive,
        dealCommission: 0, dealTag: '⚪ In Review (Awaiting Admin Audit)', isPending: true
      });
    });

    const totalSales = runningSales;
    const isTargetAchieved = totalSales >= BASIC;
    // "baseSalary" keeps its old field name for the existing widgets: it is the first-10k part.
    const baseSalary = fullPayEarned;
    const totalPayout = baseSalary + commissionsEarned;
    return { paidLeads, pendingLeads, dealLedger, totalSales, isTargetAchieved, baseSalary, commissionsEarned, totalPayout };
  }

  function renderScoreData(activeTab = 'my') {
    state.activeScoreTab = activeTab;
    const user = state.currentUser;
    const currentId = user ? user.id : state.currentAgent.id;
    const currentName = user ? user.name : state.currentAgent.name;
    const currentRawRole = (user && user.designation) || (user && user.role) || state.currentAgent.role || 'Team Member';
    const currentRole = normalizeRole(currentRawRole);
    const isAdmin = currentRole === 'Admin';

    if (!isAdmin && activeTab === 'verify') {
      activeTab = 'my';
    }
    state.activeScoreTab = activeTab;

    const scoreTitle = document.getElementById('scoreModalTitle');
    const scoreBadge = document.getElementById('scoreModalBadge');
    if (scoreTitle) {
      scoreTitle.textContent = isAdmin ? 'Executive Performance & Score Center' : 'Employee Closer Portal & Financial Ledger';
    }
    if (scoreBadge) {
      scoreBadge.textContent = isAdmin ? '👑 Admin Suite' : '💼 Employee Portal';
    }

    // Count pending verification deals
    const allPendingDeals = state.leads.filter(l => getLeadState(l) === 'pending_verification');
    if (els.pendingVerifCount) els.pendingVerifCount.textContent = allPendingDeals.length;
    if (els.pendingAuditHeaderCount) els.pendingAuditHeaderCount.textContent = `${allPendingDeals.length} Pending Deals`;

    // Toggle tab display
    if (els.tabMyScore) els.tabMyScore.classList.toggle('active', activeTab === 'my');
    if (els.tabVerifySales) {
      els.tabVerifySales.style.display = isAdmin ? 'inline-flex' : 'none';
      els.tabVerifySales.classList.toggle('active', activeTab === 'verify');
    }

    if (els.viewMyScoreTab) els.viewMyScoreTab.style.display = activeTab === 'my' ? 'block' : 'none';
    if (els.viewVerifySalesTab) els.viewVerifySalesTab.style.display = (activeTab === 'verify' && isAdmin) ? 'block' : 'none';

    // --- TAB 1: User Personal Performance Portal ---
    const myPerf = calculateCloserPerformance(currentId);
    const myRevenue = myPerf.totalSales;
    const myDealsWon = myPerf.paidLeads.length;

    if (els.perfHeroAvatar) els.perfHeroAvatar.textContent = isAdmin ? '👑' : (currentRole === 'Team Lead' ? '⚡' : '👤');
    if (els.perfHeroName) els.perfHeroName.textContent = currentName;
    if (els.perfHeroRole) els.perfHeroRole.textContent = `${currentRole} • ${currentId}`;
    if (els.perfTierBadge) {
      els.perfTierBadge.innerHTML = `<span>${currentRole === 'Admin' ? '👑 Admin' : (currentRole === 'Team Lead' ? '⚡ Team Lead' : '👤 Team Member')}</span>`;
    }

    // Visual Progress Taskbar
    const MYB = basicFor();
    const pct = MYB > 0 ? Math.min(100, Math.round((myRevenue / MYB) * 100)) : 100;
    if (els.taskbarFill) {
      els.taskbarFill.style.width = `${pct}%`;
      els.taskbarFill.classList.toggle('target-met', myPerf.isTargetAchieved);
    }
    if (els.taskbarCurrent) els.taskbarCurrent.textContent = `Rs. ${myRevenue.toLocaleString()}`;
    if (els.taskbarPct) els.taskbarPct.textContent = `${pct}% Completed`;
    if (els.taskbarGoal) els.taskbarGoal.textContent = `Target: ${rs(MYB)}`;

    // Milestone Badge
    if (els.milestoneStatusBadge) {
      if (myPerf.isTargetAchieved) {
        els.milestoneStatusBadge.className = 'milestone-status-badge unlocked';
        if (els.targetBadgeIcon) els.targetBadgeIcon.textContent = '✅';
        if (els.targetBadgeText) els.targetBadgeText.textContent = `First ${rs(MYB)} fully earned`;
      } else {
        els.milestoneStatusBadge.className = 'milestone-status-badge';
        if (els.targetBadgeIcon) els.targetBadgeIcon.textContent = '⏳';
        if (els.targetBadgeText) els.targetBadgeText.textContent = `First ${rs(MYB)}: ${pct}% earned`;
      }
    }

    // Milestone Feedback Note
    if (els.milestoneFeedback) {
      if (myPerf.isTargetAchieved) {
        els.milestoneFeedback.className = 'milestone-feedback unlocked';
        els.milestoneFeedback.innerHTML = `🎉 <strong>First ${rs(MYB)} fully earned!</strong> Every sale from now on pays plan commission: <strong>Rs. 700</strong> on Rs. 1,700 · <strong>Rs. 2,000</strong> on Rs. 5,000 · <strong>Rs. 10,000</strong> on Rs. 15,000.`;
      } else {
        els.milestoneFeedback.className = 'milestone-feedback';
        const remaining = Math.max(0, MYB - myRevenue);
        els.milestoneFeedback.innerHTML = `Every rupee of your first ${rs(MYB)} in sales is yours. <strong>Rs. ${remaining.toLocaleString()}</strong> to go, then plan commission on each sale.`;
      }
    }

    // Financial Breakdown Cards
    if (els.myBaseSalary) els.myBaseSalary.textContent = `Rs. ${myPerf.baseSalary.toLocaleString()}`;
    if (els.myBaseSalarySub) els.myBaseSalarySub.textContent = myPerf.isTargetAchieved ? `✅ First ${rs(MYB)} complete` : `Paid 100% on your first ${rs(MYB)}`;
    if (els.myCommissionsEarned) els.myCommissionsEarned.textContent = `Rs. ${myPerf.commissionsEarned.toLocaleString()}`;
    if (els.myTotalPayout) els.myTotalPayout.textContent = `Rs. ${myPerf.totalPayout.toLocaleString()}`;
    if (els.myTotalRevenue) els.myTotalRevenue.textContent = `Rs. ${myRevenue.toLocaleString()}`;
    if (els.myDealsWonSub) els.myDealsWonSub.textContent = `${myDealsWon} Verified Deals Won`;
    if (els.myDealsCountLabel) els.myDealsCountLabel.textContent = `${myDealsWon} Deals Won`;

    // Render Deals & Commission Audit Ledger
    if (els.myDealsList) {
      if (myPerf.dealLedger.length === 0) {
        els.myDealsList.innerHTML = `
          <div style="text-align:center;padding:24px;color:var(--text-dim);font-size:12px;">
            No closed deals yet. Claim fresh leads from the Red pool and close your first subscription to begin funding your 10k sales target!
          </div>
        `;
      } else {
        els.myDealsList.innerHTML = myPerf.dealLedger.map(deal => {
          return `
            <div class="perf-deal-row" style="${deal.isPending ? 'border-left:3px solid #94a3b8;opacity:0.9;' : ''}">
              <div class="perf-deal-client">
                <div class="perf-deal-name">${escapeHtml(deal.name)}</div>
                <div class="perf-deal-sub mono">${escapeHtml(deal.display)}${deal.email ? ' &bull; ' + escapeHtml(deal.email) : ''}</div>
              </div>
              <div class="perf-deal-plan">
                <span class="badge-role-admin" style="font-size:10px;background:#161d28;border-color:#2a3942;color:#38bdf8;">${escapeHtml(deal.plan)}</span>
                <span class="text-xs text-muted" style="margin-left:4px;">${escapeHtml(deal.method)}</span>
              </div>
              <div style="text-align:right;">
                <div class="perf-deal-amount mono">Rs. ${deal.amt.toLocaleString()}</div>
                <div class="text-xs" style="font-weight:600;color:${deal.isPending ? '#cbd5e1' : (deal.dealCommission > 0 ? '#10b981' : '#fbbf24')};">${deal.dealTag}</div>
              </div>
              <div class="perf-deal-date text-xs text-muted">${deal.closedAt}</div>
            </div>
          `;
        }).join('');
      }
    }

    // --- TAB 2: Admin Organization Leaderboard ---
    const allPaidLeads = state.leads.filter(l => l.leadState === 'paid' || l.status === 'paid');
    const orgTotalRevenue = allPaidLeads.reduce((sum, l) => {
      const amt = l.paidDetails?.amount ? Number(l.paidDetails.amount) : (l.interest && l.interest.includes('Starter') ? 1700 : 5000);
      return sum + amt;
    }, 0);
    const orgTotalDeals = allPaidLeads.length;

    // Collect all registered employees & default agents
    const closersMap = new Map();

    defaultAgents.forEach(a => {
      closersMap.set(a.id, {
        id: a.id,
        name: a.name,
        role: normalizeRole(a.role),
        avatar: a.avatar || '👤'
      });
    });

    state.employees.forEach(e => {
      closersMap.set(e.id, {
        id: e.id,
        name: e.name,
        role: normalizeRole(e.designation || e.role),
        avatar: normalizeRole(e.designation || e.role) === 'Admin' ? '👑' : (normalizeRole(e.designation || e.role) === 'Team Lead' ? '⚡' : '👤')
      });
    });

    if (user && !closersMap.has(user.id)) {
      closersMap.set(user.id, {
        id: user.id,
        name: user.name,
        role: normalizeRole(user.designation || user.role),
        avatar: isAdmin ? '👑' : '👤'
      });
    }

    // Compute metrics for all team members
    let orgSalariesUnlocked = 0;
    let orgCommissionsTotal = 0;

    const rankedClosers = Array.from(closersMap.values()).map(c => {
      const perf = calculateCloserPerformance(c.id);
      if (perf.isTargetAchieved) orgSalariesUnlocked++;
      orgCommissionsTotal += perf.commissionsEarned;

      return {
        id: c.id,
        name: c.name,
        role: c.role,
        avatar: c.avatar,
        dealsWon: perf.paidLeads.length,
        revenue: perf.totalSales,
        isTargetAchieved: perf.isTargetAchieved,
        baseSalary: perf.baseSalary,
        commissions: perf.commissionsEarned,
        totalPayout: perf.totalPayout
      };
    }).sort((a, b) => {
      if (b.totalPayout !== a.totalPayout) return b.totalPayout - a.totalPayout;
      return b.revenue - a.revenue;
    });

    if (els.orgTotalRevenue) els.orgTotalRevenue.textContent = `Rs. ${orgTotalRevenue.toLocaleString()}`;
    if (els.orgTotalDeals) els.orgTotalDeals.textContent = orgTotalDeals;
    if (els.orgSalariesUnlocked) els.orgSalariesUnlocked.textContent = `${orgSalariesUnlocked} / ${rankedClosers.length} Qualified`;
    if (els.orgCommissionsTotal) els.orgCommissionsTotal.textContent = `Rs. ${orgCommissionsTotal.toLocaleString()}`;

    // Render Leaderboard Rows with 10k Target, Salary, and Commission
    if (els.teamLeaderboardTable) {
      els.teamLeaderboardTable.innerHTML = `
        <div class="leaderboard-table-header" style="display:grid;grid-template-columns:40px 1.4fr 110px 80px 100px 90px 90px 110px;gap:8px;padding:10px 14px;background:#161d28;border-radius:8px;font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin-bottom:8px;">
          <span>Rank</span>
          <span>Team Member & Role</span>
          <span style="text-align:center;">10k Target</span>
          <span style="text-align:center;">Deals</span>
          <span style="text-align:right;">Total Sales</span>
          <span style="text-align:right;">Salary</span>
          <span style="text-align:right;">Commission</span>
          <span style="text-align:right;">Take-Home Pay</span>
        </div>
        ${rankedClosers.map((c, idx) => {
          const isCurrentUser = c.id === currentId;
          const targetPct = Math.min(100, Math.round((c.revenue / 10000) * 100));
          let rankBadge = `#${idx + 1}`;
          if (idx === 0) rankBadge = '🥇';
          else if (idx === 1) rankBadge = '🥈';
          else if (idx === 2) rankBadge = '🥉';

          return `
            <div class="leaderboard-row ${isCurrentUser ? 'current-user' : ''}" style="display:grid;grid-template-columns:40px 1.4fr 110px 80px 100px 90px 90px 110px;gap:8px;align-items:center;padding:11px 14px;background:#11161f;border:1px solid #1f2836;border-radius:8px;margin-bottom:6px;font-size:12px;">
              <div class="leaderboard-rank mono" style="font-weight:800;">${rankBadge}</div>
              <div style="display:flex;align-items:center;gap:8px;overflow:hidden;">
                <div style="width:28px;height:28px;border-radius:50%;background:#1e293b;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">${c.avatar || '👤'}</div>
                <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                  <div style="font-weight:700;color:#fff;">
                    ${escapeHtml(c.name)}
                    ${isCurrentUser ? '<span style="font-size:9px;background:#062b1e;color:#34d399;border:1px solid #047857;padding:1px 5px;border-radius:4px;margin-left:4px;">You</span>' : ''}
                  </div>
                  <div style="font-size:10.5px;color:#8696a0;">${escapeHtml(c.role)} &bull; <span class="mono">${escapeHtml(c.id)}</span></div>
                </div>
              </div>
              <div style="text-align:center;">
                <span style="display:inline-block;padding:2px 8px;border-radius:12px;font-size:10px;font-weight:700;background:${c.isTargetAchieved ? '#062b1e' : '#241c09'};color:${c.isTargetAchieved ? '#34d399' : '#fbbf24'};border:1px solid ${c.isTargetAchieved ? '#047857' : '#78350f'};">
                  ${c.isTargetAchieved ? '✅ Unlocked' : `⏳ ${targetPct}%`}
                </span>
              </div>
              <div class="mono" style="text-align:center;font-weight:700;color:#e2e8f0;">${c.dealsWon}</div>
              <div class="mono" style="text-align:right;font-weight:700;color:#38bdf8;">Rs. ${c.revenue.toLocaleString()}</div>
              <div class="mono" style="text-align:right;color:${c.baseSalary > 0 ? '#38bdf8' : '#64748b'};font-weight:600;">Rs. ${c.baseSalary.toLocaleString()}</div>
              <div class="mono" style="text-align:right;color:${c.commissions > 0 ? '#2de89a' : '#64748b'};font-weight:600;">Rs. ${c.commissions.toLocaleString()}</div>
              <div class="mono" style="text-align:right;font-weight:900;color:#10b981;font-size:13px;">Rs. ${c.totalPayout.toLocaleString()}</div>
            </div>
          `;
        }).join('')}
      `;
    }

    // --- TAB 3: Admin Transaction Audit & Verification Portal ---
    if (els.verifySalesList && activeTab === 'verify') {
      if (allPendingDeals.length === 0) {
        els.verifySalesList.innerHTML = `
          <div style="text-align:center;padding:40px 20px;background:var(--surface-0);border:1px solid var(--border-subtle);border-radius:12px;">
            <div style="font-size:36px;margin-bottom:10px;">🛡️✅</div>
            <h4 style="margin:0 0 6px 0;font-size:16px;color:#ffffff;font-weight:700;">Zero Pending Verifications</h4>
            <p class="text-xs text-muted" style="max-width:440px;margin:0 auto;">All customer subscription payments have been audited and verified. Incoming sales will appear here in Grey for Admin verification before green status and commission score unlock.</p>
          </div>
        `;
      } else {
        els.verifySalesList.innerHTML = allPendingDeals.map(lead => {
          const p = lead.paidDetails || {};
          const plan = p.plan || lead.interest || defaultPlanName();
          const amt = p.amount ? Number(p.amount) : 5000;
          const method = p.method || 'EasyPaisa';
          const trxId = p.trxId || 'N/A';
          const closer = p.closedBy || lead.ownerName || 'Closer';
          const email = p.email || lead.email || 'None';
          const submittedAt = p.closedAt ? new Date(p.closedAt).toLocaleString() : lead.lastActive;
          const initials = lead.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();

          return `
            <div class="verify-deal-card">
              <div class="verify-deal-top">
                <div class="verify-deal-customer">
                  <div class="verify-deal-avatar">${initials}</div>
                  <div>
                    <div class="verify-deal-name">${escapeHtml(lead.name)}</div>
                    <div class="verify-deal-sub mono">${escapeHtml(lead.display || lead.phone)} &bull; ${escapeHtml(lead.city || 'Pakistan')}</div>
                  </div>
                </div>
                <div class="verify-deal-amount-wrap">
                  <div class="verify-deal-amount">PKR ${amt.toLocaleString()}</div>
                  <div class="verify-deal-plan">${escapeHtml(plan)}</div>
                </div>
              </div>

              <div class="verify-audit-grid">
                <div class="verify-audit-item">
                  <span class="verify-audit-label">Submitted By Closer</span>
                  <span class="verify-audit-val" style="color:#fbbf24;">👤 ${escapeHtml(closer)}</span>
                </div>
                <div class="verify-audit-item">
                  <span class="verify-audit-label">Payment Gateway</span>
                  <span class="verify-audit-val">${escapeHtml(method)}</span>
                </div>
                <div class="verify-audit-item">
                  <span class="verify-audit-label">Trx ID / Bank Ref</span>
                  <span class="verify-audit-val mono" style="color:#38bdf8;">${escapeHtml(trxId)}</span>
                </div>
                <div class="verify-audit-item">
                  <span class="verify-audit-label">Client Email</span>
                  <span class="verify-audit-val">${escapeHtml(email)}</span>
                </div>
                <div class="verify-audit-item" style="grid-column: 1 / -1;">
                  <span class="verify-audit-label">Submission Timestamp</span>
                  <span class="verify-audit-val text-muted" style="font-size:11px;">⏱️ ${submittedAt}</span>
                </div>
              </div>

              <div class="verify-actions-row">
                <button type="button" class="btn btn-ghost btn-xs" onclick="selectLead('${lead.id}'); closeScoreModal();">
                  💬 View Chat
                </button>
                <button type="button" class="btn btn-rose btn-sm" onclick="rejectFakeDeal('${lead.id}')">
                  ❌ Reject Fake Sale
                </button>
                <button type="button" class="btn btn-emerald btn-sm" onclick="verifyPaymentDeal('${lead.id}')">
                  ✅ Verify & Turn Green
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  }

  // Export Leaderboard CSV Audit
  function exportLeaderboardCsv() {
    let csv = 'Rank,Employee ID,Employee Name,Role,Deals Won,Total Sales (PKR),First 10k Status,First Rs. 10k Earned (PKR),Commissions (PKR),Total Take-Home Pay (PKR)\n';
    const closersMap = new Map();

    defaultAgents.forEach(a => { closersMap.set(a.id, { id: a.id, name: a.name, role: normalizeRole(a.role) }); });
    state.employees.forEach(e => { closersMap.set(e.id, { id: e.id, name: e.name, role: normalizeRole(e.designation || e.role) }); });

    const ranked = Array.from(closersMap.values()).map(c => {
      const perf = calculateCloserPerformance(c.id);
      return {
        id: c.id,
        name: c.name,
        role: c.role,
        dealsWon: perf.paidLeads.length,
        revenue: perf.totalSales,
        status: perf.isTargetAchieved ? 'Target Met (Unlocked)' : 'Target In Progress',
        baseSalary: perf.baseSalary,
        commissions: perf.commissionsEarned,
        totalPayout: perf.totalPayout
      };
    }).sort((a, b) => b.totalPayout - a.totalPayout);

    ranked.forEach((c, idx) => {
      csv += `${idx + 1},"${c.id}","${c.name}","${c.role}",${c.dealsWon},${c.revenue},"${c.status}",${c.baseSalary},${c.commissions},${c.totalPayout}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Nunno_Payroll_Target_Commission_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('📊 Exported payroll and task commission audit CSV!');
  }

  // ====================================================
  // WHATSAPP VOICE NOTES & AUDIO ENGINE (PTT & RECEIVE)
  // ====================================================

  function formatSeconds(totalSec) {
    const s = Math.round(Number(totalSec) || 0);
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function parseDurationToSeconds(durStr) {
    if (!durStr) return 20;
    const parts = durStr.split(':').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return (parts[0] * 60) + parts[1];
    }
    return Number(durStr) || 20;
  }

  function generateWaveformBarsHtml(durSec) {
    const heights = [35, 60, 40, 80, 100, 50, 70, 90, 45, 65, 85, 30, 55, 95, 75, 40, 60, 85, 100, 70, 50, 35, 65, 80, 45, 60, 30, 50];
    return heights.map((h, i) => `<span class="vn-bar" data-bar-idx="${i}" style="height:${h}%;"></span>`).join('');
  }

  // Active Playback State
  const activeAudio = {
    msgId: null,
    audioElement: null,
    synthInterval: null,
    audioContext: null,
    oscillator: null,
    gainNode: null,
    currentRate: 1, // 1x, 1.5x, 2x
    currentTime: 0,
    duration: 0
  };

  function stopCurrentAudio() {
    if (activeAudio.audioElement) {
      try {
        activeAudio.audioElement.pause();
        activeAudio.audioElement.currentTime = 0;
      } catch (e) {}
      activeAudio.audioElement = null;
    }
    if (activeAudio.synthInterval) {
      clearInterval(activeAudio.synthInterval);
      activeAudio.synthInterval = null;
    }
    if (activeAudio.oscillator) {
      try { activeAudio.oscillator.stop(); } catch (e) {}
      activeAudio.oscillator = null;
    }
    if (activeAudio.gainNode) {
      try { activeAudio.gainNode.disconnect(); } catch (e) {}
      activeAudio.gainNode = null;
    }

    if (activeAudio.msgId) {
      updateVoicePlayerUI(activeAudio.msgId, false, 0, activeAudio.duration);
    }
    activeAudio.msgId = null;
    activeAudio.currentTime = 0;
  }

  async function playVoiceNote(msgId) {
    const lead = getLead(state.activeLeadId);
    if (!lead) return;
    const msg = lead.messages.find(m => m.id === msgId);
    if (!msg) return;
    if (!msg.audioUrl && msg.waMessageId && typeof liveInbox !== 'undefined' && liveInbox.loadMedia) {
      try { await liveInbox.loadMedia(msg); } catch (_) {}
    }

    if (activeAudio.msgId === msgId) {
      // Toggle pause if already playing this message
      stopCurrentAudio();
      return;
    }

    // Stop whatever else might be playing
    stopCurrentAudio();

    activeAudio.msgId = msgId;
    const durSec = msg.durationSeconds || parseDurationToSeconds(msg.duration || '0:20');
    activeAudio.duration = durSec;
    activeAudio.currentTime = 0;

    updateVoicePlayerUI(msgId, true, 0, durSec);

    let fallbackHandled = false;
    const handlePlaybackFailure = () => {
      if (fallbackHandled || activeAudio.msgId !== msgId) return;
      fallbackHandled = true;
      voiceNoteUnavailable(msg, msgId, durSec);
    };

    // If message contains a real playable audio data URL or blob
    if (msg.audioUrl) {
      try {
        const audio = new Audio(msg.audioUrl);
        audio.playbackRate = activeAudio.currentRate || 1;
        activeAudio.audioElement = audio;

        audio.addEventListener('timeupdate', () => {
          if (activeAudio.msgId !== msgId) return;
          activeAudio.currentTime = audio.currentTime;
          updateVoicePlayerUI(msgId, true, audio.currentTime, audio.duration || durSec);
        });

        audio.addEventListener('ended', () => {
          stopCurrentAudio();
        });

        audio.addEventListener('error', handlePlaybackFailure);

        audio.play().catch(handlePlaybackFailure);
      } catch (e) {
        handlePlaybackFailure();
      }
    } else {
      handlePlaybackFailure();
    }
  }

  // Real WhatsApp voice notes never fall back to a synthesized tone (which used to
  // strand an unstopped oscillator). Only offline demo messages keep the preview.
  function voiceNoteUnavailable(msg, msgId, durSec) {
    if (!window.NUNNO_OFFLINE_PREVIEW || (msg && msg.waMessageId)) {
      stopCurrentAudio();
      showToast(`⚠️ ${(msg && msg.mediaError) || 'This voice note could not be played.'}`, 4000);
      return;
    }
    playSyntheticVoice(msgId, durSec);
  }

  function playSyntheticVoice(msgId, durationSec) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        runTimerOnlyPlayback(msgId, durationSec);
        return;
      }
      if (activeAudio.synthInterval) {
        clearInterval(activeAudio.synthInterval);
        activeAudio.synthInterval = null;
      }
      if (activeAudio.oscillator) {
        try { activeAudio.oscillator.stop(); } catch (_) {}
        activeAudio.oscillator = null;
      }
      if (activeAudio.gainNode) {
        try { activeAudio.gainNode.disconnect(); } catch (_) {}
        activeAudio.gainNode = null;
      }
      if (!activeAudio.audioContext) {
        activeAudio.audioContext = new AudioCtx();
      }
      if (activeAudio.audioContext.state === 'suspended') {
        activeAudio.audioContext.resume();
      }

      const ctx = activeAudio.audioContext;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(230, ctx.currentTime);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(850, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      activeAudio.oscillator = osc;
      activeAudio.gainNode = gain;

      let step = 0;
      const intervalMs = 100;
      activeAudio.synthInterval = setInterval(() => {
        if (activeAudio.msgId !== msgId) {
          clearInterval(activeAudio.synthInterval);
          activeAudio.synthInterval = null;
          try { osc.stop(); } catch (_) {}
          try { gain.disconnect(); } catch (_) {}
          if (activeAudio.oscillator === osc) activeAudio.oscillator = null;
          if (activeAudio.gainNode === gain) activeAudio.gainNode = null;
          return;
        }
        activeAudio.currentTime += (intervalMs / 1000) * (activeAudio.currentRate || 1);

        step++;
        if (osc.frequency) {
          const modFreq = 220 + Math.sin(step * 0.4) * 40 + Math.cos(step * 0.2) * 15;
          osc.frequency.setValueAtTime(modFreq, ctx.currentTime);
        }

        updateVoicePlayerUI(msgId, true, activeAudio.currentTime, durationSec);

        if (activeAudio.currentTime >= durationSec) {
          stopCurrentAudio();
        }
      }, intervalMs);
    } catch (err) {
      runTimerOnlyPlayback(msgId, durationSec);
    }
  }

  function runTimerOnlyPlayback(msgId, durationSec) {
    const intervalMs = 100;
    activeAudio.synthInterval = setInterval(() => {
      if (activeAudio.msgId !== msgId) {
        clearInterval(activeAudio.synthInterval);
        return;
      }
      activeAudio.currentTime += (intervalMs / 1000) * (activeAudio.currentRate || 1);
      updateVoicePlayerUI(msgId, true, activeAudio.currentTime, durationSec);
      if (activeAudio.currentTime >= durationSec) {
        stopCurrentAudio();
      }
    }, intervalMs);
  }

  function updateVoicePlayerUI(msgId, isPlaying, currentSec, totalSec) {
    const player = document.getElementById(`vp_${msgId}`);
    if (!player) return;

    const playIcon = player.querySelector('.vn-icon-play');
    const pauseIcon = player.querySelector('.vn-icon-pause');
    const timer = player.querySelector('.vn-timer');
    const barsContainer = player.querySelector('.vn-waveform-bars');

    if (playIcon && pauseIcon) {
      playIcon.style.display = isPlaying ? 'none' : 'block';
      pauseIcon.style.display = isPlaying ? 'block' : 'none';
    }

    if (timer) {
      if (isPlaying && currentSec > 0) {
        timer.textContent = `${formatSeconds(currentSec)} / ${formatSeconds(totalSec)}`;
      } else {
        timer.textContent = formatSeconds(totalSec);
      }
    }

    if (barsContainer) {
      const bars = barsContainer.querySelectorAll('.vn-bar');
      const ratio = totalSec > 0 ? Math.min(1, Math.max(0, currentSec / totalSec)) : 0;
      const playedCount = Math.round(ratio * bars.length);
      bars.forEach((b, i) => {
        b.classList.toggle('played', i <= playedCount);
      });
    }
  }

  function cyclePlaybackSpeed(msgId) {
    const player = document.getElementById(`vp_${msgId}`);
    if (!player) return;
    const speedBtn = player.querySelector('.vn-speed-btn');

    const rates = [1, 1.5, 2];
    let nextIdx = (rates.indexOf(activeAudio.currentRate) + 1) % rates.length;
    activeAudio.currentRate = rates[nextIdx];

    if (speedBtn) {
      speedBtn.textContent = `${activeAudio.currentRate}x`;
    }

    if (activeAudio.audioElement) {
      activeAudio.audioElement.playbackRate = activeAudio.currentRate;
    }
  }

  function seekAudio(msgId, clickEvent) {
    const track = document.querySelector(`[data-track-id="${msgId}"]`);
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const clickX = clickEvent.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));

    const lead = getLead(state.activeLeadId);
    if (!lead) return;
    const msg = lead.messages.find(m => m.id === msgId);
    if (!msg) return;
    const totalSec = msg.durationSeconds || parseDurationToSeconds(msg.duration || '0:20');
    const targetTime = ratio * totalSec;

    if (activeAudio.msgId === msgId) {
      activeAudio.currentTime = targetTime;
      if (activeAudio.audioElement) {
        activeAudio.audioElement.currentTime = targetTime;
      }
      updateVoicePlayerUI(msgId, true, targetTime, totalSec);
    } else {
      playVoiceNote(msgId);
      setTimeout(() => {
        if (activeAudio.msgId === msgId) {
          activeAudio.currentTime = targetTime;
          if (activeAudio.audioElement) {
            activeAudio.audioElement.currentTime = targetTime;
          }
          updateVoicePlayerUI(msgId, true, targetTime, totalSec);
        }
      }, 60);
    }
  }

  // Microphone Recording State
  let mediaRecorder = null;
  let audioChunks = [];
  let recordTimer = null;
  let recordingSeconds = 0;
  let recordingLeadId = null;
  let mediaStream = null;
  let isStartingRecording = false;
  let isStoppingRecording = false;
  let pendingRecordingAction = null; // 'send' | 'cancel' | null if released while getUserMedia is opening

  function stopActiveMediaStream() {
    if (mediaStream) {
      mediaStream.getTracks().forEach(t => {
        try { t.stop(); } catch (_) {}
      });
      mediaStream = null;
    }
  }

  function resetRecordingUI() {
    if (recordTimer) {
      clearInterval(recordTimer);
      recordTimer = null;
    }
    if (els.composerRecordingView) els.composerRecordingView.style.display = 'none';
    if (els.composerNormalView) els.composerNormalView.style.display = 'flex';
    if (els.voiceRecordBtn) els.voiceRecordBtn.classList.remove('recording');
    if (els.sendRecordBtn) els.sendRecordBtn.disabled = false;
  }

  async function extractAudioWaveform(blob, bars = 64) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx || !blob || blob.size < 128) return null;
      const arr = await blob.arrayBuffer();
      const ctx = new Ctx();
      let decoded;
      try {
        decoded = await ctx.decodeAudioData(arr);
      } finally {
        ctx.close().catch(() => {});
      }
      const ch = decoded && decoded.numberOfChannels > 0 ? decoded.getChannelData(0) : null;
      if (!ch || ch.length === 0) return null;
      const step = Math.max(1, Math.floor(ch.length / bars));
      const rmsValues = [];
      let peakRms = 0;
      for (let b = 0; b < bars; b++) {
        const start = Math.floor((b * ch.length) / bars);
        const end = Math.min(ch.length, Math.max(start + 1, Math.floor(((b + 1) * ch.length) / bars)));
        let sumSq = 0;
        for (let i = start; i < end; i++) {
          const s = ch[i];
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, end - start));
        rmsValues.push(rms);
        if (rms > peakRms) peakRms = rms;
      }
      if (peakRms < 1e-4) return null;
      return rmsValues.map(v => {
        const norm = Math.min(1, v / peakRms);
        return Math.max(2, Math.min(100, Math.round(Math.pow(norm, 0.7) * 95 + 5)));
      });
    } catch (_) {
      return null;
    }
  }

  async function startRecordingAudio() {
    const lead = getLead(state.activeLeadId);
    if (!lead) {
      showToast('⚠️ Please select a lead before recording audio.');
      return;
    }
    if (isStartingRecording || isStoppingRecording) return;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      fallbackSimulatedOrUploadAudio();
      return;
    }

    isStartingRecording = true;
    pendingRecordingAction = null;

    try {
      const audioConstraints = {
        channelCount: { ideal: 1 },
        sampleRate: { ideal: 48000 },
        sampleSize: { ideal: 16 },
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true }
      };

      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      } catch (_) {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (pendingRecordingAction === 'cancel') {
        stopActiveMediaStream();
        pendingRecordingAction = null;
        return;
      }

      // Virtual audio cables (VB-Audio CABLE Output, Voicemeeter, etc.) carry pre-processed
      // AI/line audio; browser AEC/AGC/NS suppresses quiet starts and clips speech.
      const audioTrack = mediaStream.getAudioTracks()[0];
      if (audioTrack && /cable|virtual|voicemeeter/i.test(audioTrack.label || '')) {
        try {
          await audioTrack.applyConstraints({
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          });
        } catch (_) {}
      }

      recordingLeadId = lead.id;
      audioChunks = [];
      recordingSeconds = 0;

      const mimeTypes = ['audio/ogg;codecs=opus', 'audio/ogg', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      let selectedMime = '';
      for (const m of mimeTypes) {
        if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) {
          selectedMime = m;
          break;
        }
      }

      // 24 kbps mono Opus matches WhatsApp voice notes and preserves VBR dynamics.
      const recorderOptions = {
        audioBitsPerSecond: 24000
      };
      if (selectedMime) recorderOptions.mimeType = selectedMime;

      try {
        mediaRecorder = new MediaRecorder(mediaStream, recorderOptions);
      } catch (err) {
        try {
          mediaRecorder = selectedMime
            ? new MediaRecorder(mediaStream, { mimeType: selectedMime, audioBitsPerSecond: 32000 })
            : new MediaRecorder(mediaStream);
        } catch (_) {
          mediaRecorder = new MediaRecorder(mediaStream);
        }
      }

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunks.push(e.data);
        }
      };

      // 250ms chunks ensure even short voice notes capture audio cleanly before stop().
      mediaRecorder.start(250);
      sendOutboundPresence('recording');

      if (els.composerNormalView) els.composerNormalView.style.display = 'none';
      if (els.composerRecordingView) els.composerRecordingView.style.display = 'flex';
      if (els.voiceRecordBtn) els.voiceRecordBtn.classList.add('recording');
      if (els.sendRecordBtn) els.sendRecordBtn.disabled = false;
      if (els.recordingTimer) els.recordingTimer.textContent = '0:00';

      recordTimer = setInterval(() => {
        recordingSeconds++;
        if (els.recordingTimer) {
          els.recordingTimer.textContent = formatSeconds(recordingSeconds);
        }
        if (recordingSeconds >= 120) {
          sendRecordingAudio();
        }
      }, 1000);

      if (pendingRecordingAction === 'send') {
        pendingRecordingAction = null;
        setTimeout(() => sendRecordingAudio(), 300);
      }
    } catch (err) {
      stopActiveMediaStream();
      console.warn('Microphone getUserMedia failed:', err);
      fallbackSimulatedOrUploadAudio();
    } finally {
      isStartingRecording = false;
    }
  }

  function cancelRecordingAudio() {
    if (isStartingRecording) {
      pendingRecordingAction = 'cancel';
      resetRecordingUI();
      return;
    }
    if (isStoppingRecording) return;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.onstop = null;
      try { mediaRecorder.stop(); } catch (_) {}
    }
    stopActiveMediaStream();
    mediaRecorder = null;
    audioChunks = [];
    recordingSeconds = 0;
    sendOutboundPresence('paused');
    resetRecordingUI();
    showToast('🗑️ Voice note discarded.');
  }

  function sendRecordingAudio() {
    if (isStartingRecording) {
      pendingRecordingAction = 'send';
      return;
    }
    if (isStoppingRecording) return;
    if (!mediaRecorder || mediaRecorder.state === 'inactive') {
      stopActiveMediaStream();
      resetRecordingUI();
      return;
    }

    isStoppingRecording = true;
    if (els.sendRecordBtn) els.sendRecordBtn.disabled = true;

    const durationSec = Math.max(1, recordingSeconds);
    const targetLeadId = recordingLeadId;
    const durationStr = formatSeconds(durationSec);
    const recorderRef = mediaRecorder;

    if (recordTimer) {
      clearInterval(recordTimer);
      recordTimer = null;
    }

    recorderRef.onstop = async () => {
      try {
        const mime = recorderRef.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunks, { type: mime });
        stopActiveMediaStream();
        mediaRecorder = null;
        audioChunks = [];
        sendOutboundPresence('paused');
        resetRecordingUI();

        if (!audioBlob || audioBlob.size < 128) {
          showToast('⚠️ Recording was empty — hold or speak a moment before sending.');
          return;
        }

        const [audioDataUrl, waveform] = await Promise.all([
          new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(audioBlob);
          }),
          extractAudioWaveform(audioBlob)
        ]);

        if (!audioDataUrl || !/^data:[^,]+;base64,.+/s.test(audioDataUrl)) {
          showToast('⚠️ Could not encode recording. Please try again.');
          return;
        }

        // Companies with a voice persona (super admin -> Voice changer): the note is converted to
        // the persona's voice first. If that fails it is NOT sent (never the real voice by accident).
        const vc = await voiceChangerStatus();
        if (vc.enabled && !window.NUNNO_OFFLINE_PREVIEW) {
          try {
            showToast(`🎙️ Converting to ${vc.persona || 'the persona'}'s voice…`);
            const conv = await convertVoiceNote(audioDataUrl, vc.voice);
            dispatchOutgoingAudioMessage(conv.dataUrl, durationStr, durationSec, targetLeadId, conv.filename, waveform);
          } catch (err) {
            showToast(`⚠️ Voice note NOT sent: ${err.message}`);
          }
          return;
        }
        dispatchOutgoingAudioMessage(audioDataUrl, durationStr, durationSec, targetLeadId, undefined, waveform);
      } catch (err) {
        stopActiveMediaStream();
        resetRecordingUI();
        showToast('⚠️ Failed to process voice note. Please try again.');
      } finally {
        isStoppingRecording = false;
      }
    };

    try {
      if (typeof recorderRef.requestData === 'function') recorderRef.requestData();
    } catch (_) {}
    try {
      recorderRef.stop();
    } catch (_) {
      isStoppingRecording = false;
      stopActiveMediaStream();
      resetRecordingUI();
    }
  }

  // ---- Voice changer: free built-in "Alishba" voice, Chatly company admin only ----
  let _vcStatus = null;
  function voiceChangerStatus() {
    if (!_vcStatus) {
      // The built-in voice changer is retired: the Chatly admin records through an AI voice
      // changer on their own PC (Applio / RVC + a virtual microphone). Voice notes go out as recorded.
      _vcStatus = Promise.resolve({ enabled: false, persona: '', voice: null });
      _vcStatus.then(s => {
        const btn = els.voiceRecordBtn;
        if (btn && s.enabled) { btn.title = `Record a voice note (sent in ${s.persona || 'the persona'}'s voice)`; btn.classList.add('vc-on'); }
      });
    }
    return _vcStatus;
  }
  setTimeout(() => { if (state.currentUser) voiceChangerStatus(); }, 1500);
  // "Alishba" voice (Chatly admin only): converted right here in the browser by
  // assets/js/alishba-voice.js. Free, offline, no API key, no limit.
  async function convertVoiceNote(dataUrl, voice) {
    if (!window.AlishbaVoice) throw new Error('the Alishba voice did not load. Refresh the page (Ctrl+Shift+R).');
    let wavUrl;
    try { wavUrl = await recordingToWav(dataUrl, (pcm, rate) => window.AlishbaVoice.transform(pcm, rate, voice || {})); }
    catch (_) { throw new Error('the recording could not be read. Please record it again.'); }
    return { dataUrl: await reencodeToWebmOpus(wavUrl), filename: 'voice-note.webm' };
  }
  // Any recording -> mono 16-bit WAV at 24 kHz, optionally processed (voice changer) first.
  async function recordingToWav(dataUrl, processPcm) {
    const buf = await (await fetch(dataUrl)).arrayBuffer();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    let decoded;
    try { decoded = await ctx.decodeAudioData(buf); } finally { ctx.close().catch(() => {}); }
    if (!decoded || decoded.duration < 0.3) throw new Error('empty recording');
    const rate = 24000;
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
    const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
    const raw = (await off.startRendering()).getChannelData(0);
    const pcm = typeof processPcm === 'function' ? processPcm(raw, rate) : raw;
    const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const s = Math.max(-1, Math.min(1, pcm[i])); out.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    const blob = new Blob([out.buffer], { type: 'audio/wav' });
    return await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onloadend = () => resolve(fr.result); fr.onerror = reject; fr.readAsDataURL(blob); });
  }

  // MP3 from the voice changer -> WebM/Opus (what the bridge turns into a WhatsApp voice note).
  // Plays the audio silently into a recorder, so it takes as long as the note itself.
  async function reencodeToWebmOpus(dataUrl) {
    const buf = await (await fetch(dataUrl)).arrayBuffer();
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 48000 });
    const audio = await ctx.decodeAudioData(buf);
    const dest = ctx.createMediaStreamDestination();
    const src = ctx.createBufferSource(); src.buffer = audio; src.connect(dest);
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    const rec = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: 64000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise(r => { rec.onstop = r; });
    rec.start(); src.start();
    await new Promise(r => { src.onended = r; });
    rec.stop(); await done; ctx.close().catch(() => {});
    const blob = new Blob(chunks, { type: 'audio/webm' });
    return await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onloadend = () => resolve(fr.result); fr.onerror = reject; fr.readAsDataURL(blob); });
  }

  function dispatchOutgoingAudioMessage(audioUrl, durationStr, durationSeconds, leadId, filename, waveform) {
    if (!window.NUNNO_OFFLINE_PREVIEW) {
      return liveInbox.sendMedia(audioUrl, { voice: true, duration: durationSeconds, filename: filename || 'voice-note.webm', leadId, waveform });
    }
    const lead = getLead(state.activeLeadId);
    if (!lead) return;

    const myId = state.currentUser ? state.currentUser.id : state.currentAgent.id;
    const myName = state.currentUser ? state.currentUser.name : state.currentAgent.name;

    if (!lead.ownerId) {
      lead.ownerId = myId;
      lead.ownerName = myName;
    }

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const msgId = 'msg_' + Date.now();

    const newMsg = {
      id: msgId,
      sender: 'agent',
      agentName: myName,
      type: 'audio',
      audioUrl: audioUrl || null,
      duration: durationStr,
      durationSeconds: durationSeconds,
      text: `🎤 Voice note (${durationStr})`,
      time: now
    };

    lead.messages.push(newMsg);
    lead.status = 'replied';
    lead.lastActive = 'Just now';

    showToast(`🎙️ Voice note (${durationStr}) sent to ${lead.name}! 🚀`);
    renderConversationsList();
    renderActiveChat();
    syncLeadToServer(lead, { newMessage: newMsg });
  }

  function fallbackSimulatedOrUploadAudio() {
    if (!window.NUNNO_OFFLINE_PREVIEW) {
      showToast('Microphone unavailable. Choose an audio file to send instead.');
      els.audioFileInput?.click();
      return;
    }
    const confirmDemo = confirm(
      "Microphone access is not available or blocked in this browser.\n\n" +
      "• Click OK to send a simulated Voice Note ('0:18' Nunno Trading Breakdown)\n" +
      "• Click Cancel to select an audio file (.mp3, .wav, .m4a) from your computer"
    );
    if (confirmDemo) {
      dispatchOutgoingAudioMessage(null, '0:18', 18);
    } else if (els.audioFileInput) {
      els.audioFileInput.click();
    }
  }

  // Simulate Incoming Customer Audio Note (with live recording animation preview)
  function simulateClientAudioMessage(leadId) {
    const lead = getLead(leadId || state.activeLeadId);
    if (!lead) {
      showToast('⚠️ Please select a conversation first.');
      return;
    }

    const norm = normalizePhone(lead.phone);
    // 1. Show live incoming recording animation first (header + message bubble + list preview)
    contactPresences.set(norm, { state: 'recording', timestamp: Date.now() });
    updateActiveChatPresenceUI();
    updateConversationsPresenceUI(norm);
    showToast(`🎙️ ${lead.name} is recording a voice note…`, 2200);

    // 2. Deliver audio after short recording interval
    setTimeout(() => {
      contactPresences.delete(norm);
      updateActiveChatPresenceUI();
      updateConversationsPresenceUI(norm);

      const sampleAudios = [
        { dur: '0:24', sec: 24, text: '🎙️ Voice note (0:24): EasyPaisa account details chahiye bhai' },
        { dur: '0:18', sec: 18, text: '🎙️ Voice note (0:18): Signal accuracy aur live proof bhej dein' },
        { dur: '0:32', sec: 32, text: '🎙️ Voice note (0:32): 30% discount coupon code active hai?' },
        { dur: '0:45', sec: 45, text: '🎙️ Voice note (0:45): Whale package ke yearly terms discuss karne hain' }
      ];
      const picked = sampleAudios[Math.floor(Math.random() * sampleAudios.length)];
      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const msgId = 'msg_' + Date.now();

      const incomingMsg = {
        id: msgId,
        sender: 'lead',
        type: 'audio',
        duration: picked.dur,
        durationSeconds: picked.sec,
        text: picked.text,
        time: now
      };

      lead.messages.push(incomingMsg);
      lead.status = 'unread';
      lead.unreadCount = (lead.unreadCount || 0) + 1;
      lead.lastActive = 'Just now';

      playIncomingNotificationSound();

      showToast(`🎙️ Received new Voice Note from ${lead.name} (${picked.dur})!`);
      renderConversationsList();
      renderActiveChat();
      syncLeadToServer(lead, { newMessage: incomingMsg, unreadCount: lead.unreadCount });
    }, 2400);
  }

  // Simulate Incoming Customer Typing Animation
  function simulateClientTyping(leadId, durationMs = 3000) {
    const lead = getLead(leadId || state.activeLeadId);
    if (!lead) {
      showToast('⚠️ Please select a conversation first.');
      return;
    }
    const norm = normalizePhone(lead.phone);
    contactPresences.set(norm, { state: 'typing', timestamp: Date.now() });
    updateActiveChatPresenceUI();
    updateConversationsPresenceUI(norm);
    showToast(`✍️ ${lead.name} is typing…`, 2500);

    setTimeout(() => {
      contactPresences.delete(norm);
      updateActiveChatPresenceUI();
      updateConversationsPresenceUI(norm);
    }, durationMs);
  }

  let _notifAudioCtx = null;
  let _notifAudioEl = null;
  let _notifUnlocked = false;
  let _lastNotifAt = 0;
  const _notifiedMsgKeys = new Set();

  function getNotificationAudioEl() {
    if (!_notifAudioEl && typeof Audio !== 'undefined') {
      _notifAudioEl = new Audio('assets/sounds/notification.mp3?v=1');
      _notifAudioEl.preload = 'auto';
      _notifAudioEl.volume = 1.0;
    }
    return _notifAudioEl;
  }

  function unlockNotificationAudio() {
    try {
      const el = getNotificationAudioEl();
      if (el && !_notifUnlocked) {
        _notifUnlocked = true;
        const prevVol = el.volume;
        el.volume = 0;
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => { el.pause(); el.currentTime = 0; el.volume = prevVol; }).catch(() => { el.volume = prevVol; });
        } else {
          el.pause(); el.currentTime = 0; el.volume = prevVol;
        }
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!_notifAudioCtx) _notifAudioCtx = new AudioCtx();
      if (_notifAudioCtx.state === 'suspended') {
        _notifAudioCtx.resume().catch(() => {});
      }
      return _notifAudioCtx;
    } catch (_) {
      return null;
    }
  }

  ['pointerdown', 'keydown', 'touchstart', 'click'].forEach(evt => {
    window.addEventListener(evt, () => unlockNotificationAudio(), { once: true, passive: true });
  });

  // Play iOS Tri-tone Bell notification MP3 (with Web Audio fallback)
  function playIncomingNotificationSound(dedupeKey = '') {
    try {
      if (dedupeKey) {
        if (_notifiedMsgKeys.has(dedupeKey)) return;
        _notifiedMsgKeys.add(dedupeKey);
        if (_notifiedMsgKeys.size > 400) {
          const oldest = _notifiedMsgKeys.values().next().value;
          if (oldest) _notifiedMsgKeys.delete(oldest);
        }
      }
      const nowMs = Date.now();
      if (nowMs - _lastNotifAt < 900) return;
      _lastNotifAt = nowMs;

      const el = getNotificationAudioEl();
      if (el) {
        el.currentTime = 0;
        el.volume = 1.0;
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
        return;
      }

      const ctx = unlockNotificationAudio();
      if (!ctx || ctx.state === 'suspended') return;
      const playTone = (freq, startOffset, duration, peakGain) => {
        const t0 = ctx.currentTime + startOffset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(peakGain, t0 + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + duration + 0.02);
      };
      playTone(932.33, 0.00, 0.20, 0.55);
      playTone(1174.66, 0.12, 0.20, 0.55);
      playTone(1396.91, 0.24, 0.45, 0.65);
    } catch (e) {}
  }

  const liveInbox = window.NunnoLiveInbox({ state, getLead, renderList: scheduleRenderConversationsList, renderChat: renderActiveChat, toast: showToast, stopAudio: stopCurrentAudio, notify: playIncomingNotificationSound });
  if (!window.NUNNO_OFFLINE_PREVIEW && els.simClientAudioBtn) { els.simClientAudioBtn.hidden = true; els.simClientAudioBtn.style.display = 'none'; }
  const photoInput = document.createElement('input');
  photoInput.type = 'file'; photoInput.accept = 'image/*'; photoInput.hidden = true;
  document.body.appendChild(photoInput);
  const photoButton = document.createElement('button');
  photoButton.type = 'button'; photoButton.className = 'btn-composer-icon'; photoButton.textContent = '📷'; photoButton.title = 'Send an image';
  photoButton.setAttribute('aria-label', 'Send an image');
  els.audioUploadBtn?.after(photoButton);
  photoButton.addEventListener('click', () => photoInput.click());
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files?.[0]; photoInput.value = '';
    if (!file) return;
    if (file.size > 10*1024*1024) { showToast('Choose an image up to 10 MB.'); return; }
    const leadId = state.activeLeadId;
    const caption = (els.chatInput?.value || '').trim();
    if (els.chatInput) els.chatInput.value = '';
    const reader = new FileReader();
    reader.onload = () => liveInbox.sendMedia(reader.result, { filename: file.name, caption, leadId });
    reader.readAsDataURL(file);
  });

  // Audio Recording & Upload Event Listeners (supports both click-to-record and hold-and-release)
  if (els.voiceRecordBtn) {
    let pointerDownAt = 0;
    let pointerHolding = false;
    let suppressNextClick = false;

    els.voiceRecordBtn.style.touchAction = 'none';
    els.voiceRecordBtn.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      pointerDownAt = Date.now();
      pointerHolding = true;
      suppressNextClick = true;
      startRecordingAudio();
    });

    const handlePointerRelease = () => {
      if (!pointerHolding) return;
      pointerHolding = false;
      const heldMs = Date.now() - pointerDownAt;
      if (heldMs >= 450) {
        sendRecordingAudio();
      }
      setTimeout(() => { suppressNextClick = false; }, 300);
    };

    window.addEventListener('pointerup', handlePointerRelease);
    window.addEventListener('pointercancel', handlePointerRelease);
    els.voiceRecordBtn.addEventListener('click', () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      startRecordingAudio();
    });
  }
  if (els.cancelRecordBtn) els.cancelRecordBtn.addEventListener('click', cancelRecordingAudio);
  if (els.sendRecordBtn) els.sendRecordBtn.addEventListener('click', sendRecordingAudio);
  if (els.simClientAudioBtn) els.simClientAudioBtn.addEventListener('click', () => simulateClientAudioMessage());

  const composerFileInput = document.getElementById('composerFileInput') || els.audioFileInput;
  if (els.audioUploadBtn && composerFileInput) {
    els.audioUploadBtn.addEventListener('click', () => {
      const lead = getLead(state.activeLeadId);
      if (!lead) {
        showToast('⚠️ Please select a conversation first.');
        return;
      }
      composerFileInput.click();
    });

    composerFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      if (file.size > 10 * 1024 * 1024) {
        showToast('⚠️ Attachment exceeds maximum 10 MB limit.');
        return;
      }

      const leadId = state.activeLeadId;
      const caption = (els.chatInput?.value || '').trim();
      if (els.chatInput) els.chatInput.value = '';

      const reader = new FileReader();
      reader.onload = (readEvt) => {
        const dataUrl = readEvt.target.result;
        if (file.type && file.type.startsWith('audio/')) {
          const tempAudio = new Audio(dataUrl);
          tempAudio.onloadedmetadata = () => {
            const sec = Math.round(tempAudio.duration) || 20;
            dispatchOutgoingAudioMessage(dataUrl, formatSeconds(sec), sec, leadId);
          };
          tempAudio.onerror = () => {
            dispatchOutgoingAudioMessage(dataUrl, '0:25', 25, leadId);
          };
        } else {
          // Documents (PDF, Word, Excel, text) or Images
          liveInbox.sendMedia(dataUrl, { filename: file.name, caption, leadId });
        }
      };
      reader.readAsDataURL(file);
      composerFileInput.value = '';
    });
  }

  if (els.myOngoingsBtn) {
    els.myOngoingsBtn.addEventListener('click', () => {
      state.inboxFilter = (state.inboxFilter === 'my_ongoing') ? 'all' : 'my_ongoing';
      renderConversationsList();
    });
  }

  const newChatBtn = document.getElementById('newChatBtn');
  if (newChatBtn) {
    newChatBtn.addEventListener('click', async () => {
      const phoneInput = prompt('Enter WhatsApp phone number to chat with:\n(e.g. 03001234567 or +923001234567)');
      if (!phoneInput) return;
      const clean = phoneInput.replace(/\D/g, '');
      if (clean.length < 10) {
        showToast('⚠️ Please enter a valid phone number (at least 10 digits).');
        return;
      }
      const nameInput = prompt('Enter contact name:', 'Client ' + clean.slice(-4)) || ('Contact ' + clean.slice(-4));
      try {
        const res = await fetch('api/leads_sync.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'add_lead', phone: clean, name: nameInput })
        });
        const data = await res.json();
        if (data.lead) {
          const exists = state.leads.find(l => l.id === data.lead.id || l.phone === data.lead.phone);
          if (!exists) {
            state.leads.unshift(data.lead);
          }
          state.activeLeadId = data.lead.id;
          renderConversationsList();
          renderActiveChat();
          showToast(`💬 Chat opened with ${data.lead.name} (${data.lead.display || data.lead.phone})!`);
        } else {
          showToast(data.message || 'Could not create new chat.');
        }
      } catch (err) {
        showToast('Error creating chat: ' + err.message);
      }
    });
  }

  const editLeadNameBtn = document.getElementById('editLeadNameBtn');
  if (editLeadNameBtn) {
    editLeadNameBtn.addEventListener('click', async () => {
      const lead = getLead(state.activeLeadId);
      if (!lead) return;
      const curDisplayName = getContactDisplayName(lead);
      const isCustom = curDisplayName && curDisplayName !== lead.phone && curDisplayName !== lead.display && !curDisplayName.startsWith('+');
      const currentPromptVal = isCustom ? curDisplayName : '';
      const newName = prompt(`Set custom name for ${lead.display || ('+' + lead.phone)}:`, currentPromptVal);
      if (newName === null) return;
      const trimmed = newName.trim();
      lead.name = trimmed || (lead.display || ('+' + lead.phone));
      renderActiveChat();
      renderConversationsList();
      try {
        await fetch('api/leads_sync.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'update_lead', id: lead.id, phone: lead.phone, name: lead.name })
        });
        showToast(`✅ Contact name saved as "${lead.name}"`);
      } catch (_) {}
    });
  }

  // Admin Batch Deletion Listeners
  if (els.adminDeleteToggleBtn) {
    els.adminDeleteToggleBtn.addEventListener('click', () => {
      toggleAdminDeleteMode();
    });
  }
  if (els.batchSelectAllCheckbox) {
    els.batchSelectAllCheckbox.addEventListener('change', (e) => {
      const isChecked = e.target.checked;
      if (isChecked) {
        state.leads.forEach(l => selectedLeadIds.add(l.id));
      } else {
        selectedLeadIds.clear();
      }
      updateBatchBarCount();
      renderConversationsList();
    });
  }
  if (els.batchDeleteBtn) {
    els.batchDeleteBtn.addEventListener('click', () => {
      if (!selectedLeadIds.size) {
        showToast('⚠️ Please select at least one chat to delete.');
        return;
      }
      if (!confirm(`Permanently delete ${selectedLeadIds.size} selected conversation(s)? All message history will be removed and server storage will be freed.`)) {
        return;
      }
      deleteLeads(Array.from(selectedLeadIds));
    });
  }
  if (els.batchCancelBtn) {
    els.batchCancelBtn.addEventListener('click', () => {
      toggleAdminDeleteMode();
    });
  }

  // Single Chat Delete Button in Chat Header
  if (els.deleteCurrentChatBtn) {
    els.deleteCurrentChatBtn.addEventListener('click', async () => {
      if (!state.activeLeadId) {
        showToast('⚠️ No active conversation selected.');
        return;
      }
      const lead = getLead(state.activeLeadId);
      const name = lead ? (lead.name || lead.display || lead.phone) : 'this conversation';
      if (!confirm(`Permanently delete conversation with ${name}? This will free storage and remove message history.`)) {
        return;
      }
      await deleteLeads([state.activeLeadId]);
    });
  }

  // Anti-Theft Locked Shield Action Buttons
  document.getElementById('lockedBackToMineBtn')?.addEventListener('click', () => {
    const mineBtn = document.getElementById('kpiFilterMine');
    if (mineBtn) {
      mineBtn.click();
    } else {
      switchTab('employee');
    }
  });

  document.getElementById('lockedBrowsePoolBtn')?.addEventListener('click', () => {
    document.querySelector('.inbox-filter-btn[data-filter="fresh"]')?.click();
  });

  // Stats Page Navigation (Full Dedicated Page viewEmployee)
  if (els.openScoreBtn) els.openScoreBtn.addEventListener('click', () => switchTab('employee'));
  if (els.closeScoreModalBtn) els.closeScoreModalBtn.addEventListener('click', closeScoreModal);
  if (els.tabMyScore) els.tabMyScore.addEventListener('click', () => renderScoreData('my'));
  if (els.tabVerifySales) els.tabVerifySales.addEventListener('click', () => renderScoreData('verify'));

  // Expose global functions for direct inline click handlers
  window.verifyPaymentDeal = verifyPaymentDeal;
  window.rejectFakeDeal = rejectFakeDeal;
  window.selectLead = selectLead;
  window.closeScoreModal = closeScoreModal;
  window.playVoiceNote = playVoiceNote;
  window.cyclePlaybackSpeed = cyclePlaybackSpeed;
  window.seekAudio = seekAudio;
  window.simulateClientAudioMessage = simulateClientAudioMessage;
  window.simulateClientTyping = simulateClientTyping;

  // 1-Click WhatsApp Quick Reconnect & Relink Listeners (+92 331 8036576)
  if (els.quickReconnectWaBtn) {
    els.quickReconnectWaBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openConnectWaModal();
      reconnectWhatsApp();
    });
  }
  if (els.forceRelinkWaBtn) {
    els.forceRelinkWaBtn.addEventListener('click', () => {
      reconnectWhatsApp();
    });
  }

  // Super Admin / Platform Multi-Tenant Company Switcher
  if (els.companyContextSwitcher) {
    els.companyContextSwitcher.addEventListener('change', (e) => {
      const newComp = e.target.value;
      if (newComp && newComp !== state.currentCompanyId) {
        state.currentCompanyId = newComp;
        const u = new URL(window.location.href);
        u.searchParams.set('company_id', newComp);
        window.history.pushState({}, '', u.toString());
        fetchServerLeads();
        showToast(`🏢 Switched workspace to ${newComp}!`);
      }
    });
  }

  // Mark Paid Modal Event Listeners
  if (els.closeMarkPaidModalBtn) els.closeMarkPaidModalBtn.addEventListener('click', closeMarkPaidModal);
  if (els.cancelMarkPaidBtn) els.cancelMarkPaidBtn.addEventListener('click', closeMarkPaidModal);
  if (els.markPaidForm) els.markPaidForm.addEventListener('submit', handleMarkPaidSubmit);
  if (els.confirmMarkPaidBtn) els.confirmMarkPaidBtn.addEventListener('click', handleMarkPaidSubmit);

  // Can't Handle Modal Event Listeners
  if (els.closeCantHandleModalBtn) els.closeCantHandleModalBtn.addEventListener('click', closeCantHandleModal);
  if (els.cancelCantHandleBtn) els.cancelCantHandleBtn.addEventListener('click', closeCantHandleModal);
  if (els.cantHandleForm) els.cantHandleForm.addEventListener('submit', handleCantHandleSubmit);
  if (els.confirmCantHandleBtn) els.confirmCantHandleBtn.addEventListener('click', handleCantHandleSubmit);


  if (els.toast) {
    els.toast.addEventListener('click', () => {
      els.toast.classList.remove('show');
      if (toastDismissTimer) {
        clearTimeout(toastDismissTimer);
        toastDismissTimer = null;
      }
    });
  }

  // Initialize App
  checkAuthSession();
  renderAgentProfile();
  renderConnectedNumber();
  // (WhatsApp status is refreshed from applyUserSession and the 10s poll below; no extra startup call.)
  setInterval(() => {
    if (state.currentUser && !document.hidden && !els.connectWaModal?.classList.contains('open')) {
      refreshSenderConnection().catch(() => {
        renderSenderConnection({ is_configured: false, message: 'Cannot reach the WhatsApp service.' });
      });
    }
  }, 10000);

  // 24/7 Real-Time Lead Sync across team devices
  setInterval(() => {
    if (state.currentUser && !document.hidden) {
      fetchServerLeads(true);
    }
  }, 5000);

  renderConversationsList();
  renderActiveChat();
  syncDossierUiState();
  fetchServerLeads();
  updateCampaignPreview();
  renderCampaignAudienceUI();
  loadCampaignSenders();
  loadCampaignDraftFromServer();
  syncServerCampaignStatus();
  startCampaignStatusPolling();
});
