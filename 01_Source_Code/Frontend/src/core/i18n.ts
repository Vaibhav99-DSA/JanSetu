import type { SlaRiskLevel, SupportedLanguage, TicketStatus } from './types';

export interface UiStrings {
  brandSub: string;
  navCitizen: string;
  navOfficer: string;
  navIncidents: string;
  navTraces: string;
  navData: string;
  officerPortalBtn: string;
  fileComplaintBtn: string;
  logoutBtn: string;
  heroTitle: string;
  heroSubtitle: string;
  intakeHeading: string;
  complaintLabel: string;
  complaintLabelLive: string;
  complaintPlaceholder: string;
  namePlaceholder: string;
  contactPlaceholder: string;
  speakBtn: string;
  transcribingBtn: string;
  stopSpeakingBtn: string;
  stopTranscribeBtn: string;
  analyzeBtn: string;
  analyzingBtn: string;
  clearBtn: string;
  listeningHint: string;
  recordingAudioHint: string;
  transcribingHint: string;
  voiceReadyHint: string;
  sampleLabel: string;
  draftHeading: string;
  draftSub: string;
  draftEmptyTitle: string;
  draftEmptyBody: string;
  safeguardTitle: string;
  safeguard1: string;
  safeguard2: string;
  safeguard3: string;
  privateNoticeTitle: string;
  privateNoticeBody: string;
  unknownFieldsTitle: string;
  unknownFieldsBody: string;
  categoryLabel: string;
  selectCategoryPlaceholder: string;
  talukaLabel: string;
  selectTalukaPlaceholder: string;
  urgencyLabel: string;
  landmarkLabel: string;
  descriptionLabel: string;
  missingDetailsLabel: string;
  confirmSubmitBtn: string;
  submittingBtn: string;
  discardBtn: string;
  receiptTitle: string;
  receiptSaveCodeNote: string;
  refNumberLabel: string;
  trackingCodeLabel: string;
  copyBtn: string;
  copiedBtn: string;
  departmentLabel: string;
  expectedTimelineLabel: string;
  statusLabel: string;
  daysWord: string;
  trackHeading: string;
  trackSub: string;
  trackRefPlaceholder: string;
  trackCodePlaceholder: string;
  checkStatusBtn: string;
  checkingBtn: string;
  trackEmptyHint: string;
  trackNotFound: string;
  resolutionNoteLabel: string;
  disputeLoggedLabel: string;
  confirmResolutionBtn: string;
  disputeReopenBtn: string;
  confirmedThanks: string;
  disputePrompt: string;
  disputePlaceholder: string;
  submitDisputeBtn: string;
  reopeningBtn: string;
  cancelBtn: string;
  urgencyLow: string;
  urgencyMedium: string;
  urgencyHigh: string;
  urgencyCritical: string;
  protectedLabel: string;
  statusMap: Record<TicketStatus, string>;
  slaMap: Record<SlaRiskLevel, string>;
  extractingMsg: string;
  welcomeMsg: string;
  draftReadyMsg: string;
  fileAnotherBtn: string;
}

export const UI_STRINGS: Record<SupportedLanguage, UiStrings> = {
  en: {
    brandSub: 'Public Grievance Portal',
    navCitizen: 'Citizen Portal',
    navOfficer: 'Officer Queue',
    navIncidents: 'Grouped Issues',
    navTraces: 'Activity Log',
    navData: 'Datasets',
    officerPortalBtn: 'Officer Login',
    fileComplaintBtn: 'File Complaint',
    logoutBtn: 'Sign Out',
    heroTitle: 'Tell us what needs attention',
    heroSubtitle: 'Type or speak in English, Hindi, or Marathi. You will review everything before submitting.',
    intakeHeading: 'New Complaint',
    complaintLabel: 'Describe your complaint',
    complaintLabelLive: 'Listening — words appear live below',
    complaintPlaceholder: 'Example: Streetlight near Shivajinagar Chowk in Nanded Ward 2 is not working…',
    namePlaceholder: 'Your name (optional — kept private if sensitive)',
    contactPlaceholder: 'Mobile or email for updates (optional)',
    speakBtn: 'Speak',
    transcribingBtn: 'Transcribing…',
    stopSpeakingBtn: 'Stop Speaking',
    stopTranscribeBtn: 'Stop & Convert',
    analyzeBtn: 'Review Details',
    analyzingBtn: 'Preparing…',
    clearBtn: 'Clear',
    listeningHint: 'Words appear live above. Tap Stop when done to edit before continuing.',
    recordingAudioHint: 'Recording… tap Stop to convert your voice to text before continuing.',
    transcribingHint: 'Converting your voice note to text so you can check it first…',
    voiceReadyHint: 'Voice converted to text above. Edit any word if needed, then tap Review Details.',
    sampleLabel: 'Try an example:',
    draftHeading: 'Check your complaint before sending',
    draftSub: 'Edit any detail below if something looks wrong.',
    draftEmptyTitle: 'How this works',
    draftEmptyBody: 'Write or speak your complaint on the left. Nothing is filed until you check and confirm the details.',
    safeguardTitle: 'Citizen protections',
    safeguard1: 'Every complaint receives its own reference number and private tracking code.',
    safeguard2: 'Complaints about bribery, harassment, or safety hide your name and go straight to an officer.',
    safeguard3: 'Only you can view your complaint using your tracking code.',
    privateNoticeTitle: 'Private officer review enabled',
    privateNoticeBody: 'Your name and contact details will be kept hidden, and an officer will handle this personally.',
    unknownFieldsTitle: 'Please confirm missing details',
    unknownFieldsBody: 'We could not confidently match every field. Please choose from the dropdown below or submit for an officer to verify.',
    categoryLabel: 'Issue type',
    selectCategoryPlaceholder: '— Select issue type —',
    talukaLabel: 'Taluka / Area',
    selectTalukaPlaceholder: '— Select taluka —',
    urgencyLabel: 'Urgency',
    landmarkLabel: 'Landmark / Ward',
    descriptionLabel: 'Summary of issue',
    missingDetailsLabel: 'Helpful details to add',
    confirmSubmitBtn: 'Confirm & Submit',
    submittingBtn: 'Submitting…',
    discardBtn: 'Discard',
    receiptTitle: 'Complaint submitted',
    receiptSaveCodeNote: 'Save both numbers below — you need your tracking code to check updates privately.',
    refNumberLabel: 'Reference Number',
    trackingCodeLabel: 'Private Tracking Code',
    copyBtn: 'Copy',
    copiedBtn: 'Copied',
    departmentLabel: 'Assigned Department',
    expectedTimelineLabel: 'Expected Response',
    statusLabel: 'Current Status',
    daysWord: 'day(s)',
    trackHeading: 'Track my complaint',
    trackSub: 'Enter your reference number and private tracking code to see status or raise a concern.',
    trackRefPlaceholder: 'Reference e.g. GRV-2026-1007',
    trackCodePlaceholder: 'Tracking code e.g. JS-XXXX-XXXX',
    checkStatusBtn: 'Check Status',
    checkingBtn: 'Checking…',
    trackEmptyHint: 'Your complaint details stay private and are only shown with a matching tracking code.',
    trackNotFound: 'No matching complaint found for that reference number and tracking code.',
    resolutionNoteLabel: 'Update note',
    disputeLoggedLabel: 'Reopened concern',
    confirmResolutionBtn: 'Confirm Fixed',
    disputeReopenBtn: 'Still Not Fixed — Reopen',
    confirmedThanks: 'Thank you — you confirmed this issue is fixed.',
    disputePrompt: 'Briefly tell us what still needs attention:',
    disputePlaceholder: 'Example: The streetlight is still dark tonight.',
    submitDisputeBtn: 'Submit & Reopen',
    reopeningBtn: 'Reopening…',
    cancelBtn: 'Cancel',
    urgencyLow: 'Low',
    urgencyMedium: 'Medium',
    urgencyHigh: 'High',
    urgencyCritical: 'Critical',
    protectedLabel: 'Private Case',
    statusMap: {
      draft: 'Draft',
      open: 'Open',
      auto_resolved: 'Dispatched',
      human_review_hold: 'Under Officer Review',
      in_progress: 'In Progress',
      escalated: 'Escalated',
      resolved: 'Resolved',
      disputed: 'Reopened',
    },
    slaMap: {
      nominal: 'On Track',
      at_risk: 'Delayed Risk',
      breach_likely: 'Overdue Risk',
    },
    extractingMsg: 'Reading your complaint and preparing details for your review…',
    welcomeMsg: 'Tell us about a civic issue in English, Hindi, or Marathi. You will check the summary before it is sent.',
    draftReadyMsg: 'Please check the details on the right and confirm when ready.',
    fileAnotherBtn: 'File another complaint',
  },
  hi: {
    brandSub: 'जन शिकायत पोर्टल',
    navCitizen: 'नागरिक पोर्टल',
    navOfficer: 'अधिकारी कतार',
    navIncidents: 'समूहिक मुद्दे',
    navTraces: 'गतिविधि लॉग',
    navData: 'डेटासेट',
    officerPortalBtn: 'अधिकारी लॉगिन',
    fileComplaintBtn: 'शिकायत दर्ज करें',
    logoutBtn: 'लॉग आउट',
    heroTitle: 'अपनी समस्या हमें बताएं',
    heroSubtitle: 'हिन्दी, मराठी या अंग्रेज़ी में लिखें या बोलें। भेजने से पहले आप पूरी जानकारी जांच सकेंगे।',
    intakeHeading: 'नई शिकायत',
    complaintLabel: 'अपनी शिकायत लिखें या बोलें',
    complaintLabelLive: 'सुन रहे हैं — शब्द नीचे लाइव दिख रहे हैं',
    complaintPlaceholder: 'उदाहरण: नांदेड वार्ड 2 शिवाजीनगर चौक की स्ट्रीट लाइट बंद है…',
    namePlaceholder: 'आपका नाम (वैकल्पिक — संवेदनशील मामलों में गुप्त रखा जाएगा)',
    contactPlaceholder: 'मोबाइल या ईमेल (वैकल्पिक)',
    speakBtn: 'बोलकर लिखें',
    transcribingBtn: 'लिखा जा रहा है…',
    stopSpeakingBtn: 'बोलना रोकें',
    stopTranscribeBtn: 'रोकें व बदलें',
    analyzeBtn: 'विवरण जांचें',
    analyzingBtn: 'तैयार हो रहा है…',
    clearBtn: 'साफ़ करें',
    listeningHint: 'ऊपर शब्द लाइव दिख रहे हैं। पूरा होने पर रोकें दबाएं और जांचें।',
    recordingAudioHint: 'रिकॉर्ड हो रहा है… टेक्स्ट में बदलने के लिए रोकें दबाएं।',
    transcribingHint: 'आपकी आवाज़ को टेक्स्ट में बदला जा रहा है ताकि आप पहले पढ़ सकें…',
    voiceReadyHint: 'आपकी आवाज़ ऊपर टेक्स्ट में आ गई है। ज़रूरत हो तो सुधारें, फिर विवरण जांचें दबाएं।',
    sampleLabel: 'उदाहरण आज़माएं:',
    draftHeading: 'भेजने से पहले शिकायत जांचें',
    draftSub: 'अगर कोई जानकारी गलत हो तो नीचे बदल दें।',
    draftEmptyTitle: 'यह कैसे काम करता है',
    draftEmptyBody: 'बाईं ओर शिकायत लिखें या बोलें। आपकी पुष्टि के बिना कोई शिकायत दर्ज नहीं होगी।',
    safeguardTitle: 'नागरिक सुरक्षा',
    safeguard1: 'हर शिकायत को अपना अलग रेफ़रेंस नंबर और निजी ट्रैकिंग कोड मिलता है।',
    safeguard2: 'रिश्वत, उत्पीड़न या सुरक्षा की शिकायतों में आपका नाम गुप्त रखा जाता है।',
    safeguard3: 'सिर्फ़ आपके पास मौजूद ट्रैकिंग कोड से ही आपकी शिकायत देखी जा सकती है।',
    privateNoticeTitle: 'गोपनीय अधिकारी समीक्षा सक्रिय',
    privateNoticeBody: 'आपका नाम और संपर्क गुप्त रखे जाएंगे और एक वरिष्ठ अधिकारी व्यक्तिगत रूप से इसे देखेंगे।',
    unknownFieldsTitle: 'कृपया छूटी जानकारी चुनें',
    unknownFieldsBody: 'कुछ विवरण स्पष्ट नहीं थे। कृपया नीचे सूची से चुनें या अधिकारी सत्यापन के लिए भेजें।',
    categoryLabel: 'समस्या का प्रकार',
    selectCategoryPlaceholder: '— प्रकार चुनें —',
    talukaLabel: 'तालुका / क्षेत्र',
    selectTalukaPlaceholder: '— तालुका चुनें —',
    urgencyLabel: 'तात्कालिकता',
    landmarkLabel: 'स्थान / वार्ड',
    descriptionLabel: 'समस्या का सारांश',
    missingDetailsLabel: 'अतिरिक्त उपयोगी जानकारी',
    confirmSubmitBtn: 'पुष्टि करें व भेजें',
    submittingBtn: 'भेजा जा रहा है…',
    discardBtn: 'रद्द करें',
    receiptTitle: 'शिकायत दर्ज हो गई',
    receiptSaveCodeNote: 'ये दोनों नंबर संभाल कर रखें — स्थिति देखने के लिए निजी ट्रैकिंग कोड ज़रूरी है।',
    refNumberLabel: 'रेफ़रेंस नंबर',
    trackingCodeLabel: 'निजी ट्रैकिंग कोड',
    copyBtn: 'कॉपी करें',
    copiedBtn: 'कॉपी हुआ',
    departmentLabel: 'संबंधित विभाग',
    expectedTimelineLabel: 'अपेक्षित समय',
    statusLabel: 'वर्तमान स्थिति',
    daysWord: 'दिन',
    trackHeading: 'मेरी शिकायत ट्रैक करें',
    trackSub: 'स्थिति देखने या दोबारा खोलने के लिए अपना रेफ़रेंस नंबर और निजी ट्रैकिंग कोड दर्ज करें।',
    trackRefPlaceholder: 'रेफ़रेंस जैसे GRV-2026-1007',
    trackCodePlaceholder: 'ट्रैकिंग कोड जैसे JS-XXXX-XXXX',
    checkStatusBtn: 'स्थिति देखें',
    checkingBtn: 'जांचा जा रहा है…',
    trackEmptyHint: 'आपकी शिकायत निजी रहती है और केवल सही ट्रैकिंग कोड डालने पर ही दिखती है।',
    trackNotFound: 'इस रेफ़रेंस नंबर और ट्रैकिंग कोड से कोई शिकायत नहीं मिली।',
    resolutionNoteLabel: 'अपडेट टिप्पणी',
    disputeLoggedLabel: 'दोबारा खोली गई शिकायत',
    confirmResolutionBtn: 'समाधान की पुष्टि करें',
    disputeReopenBtn: 'समस्या हल नहीं हुई — दोबारा खोलें',
    confirmedThanks: 'धन्यवाद — आपने पुष्टि की है कि समस्या हल हो गई है।',
    disputePrompt: 'संक्षेप में बताएं कि क्या अभी बाकी है:',
    disputePlaceholder: 'उदाहरण: स्ट्रीट लाइट आज रात भी बंद है।',
    submitDisputeBtn: 'भेजें व दोबारा खोलें',
    reopeningBtn: 'दोबारा खुल रहा है…',
    cancelBtn: 'रद्द करें',
    urgencyLow: 'कम',
    urgencyMedium: 'मध्यम',
    urgencyHigh: 'उच्च',
    urgencyCritical: 'गंभीर',
    protectedLabel: 'गोपनीय मामला',
    statusMap: {
      draft: 'ड्राफ़्ट',
      open: 'खुली',
      auto_resolved: 'भेज दिया गया',
      human_review_hold: 'अधिकारी समीक्षा में',
      in_progress: 'कार्य प्रगति पर',
      escalated: 'उच्च स्तर पर भेजा',
      resolved: 'समाधान हुआ',
      disputed: 'दोबारा खोली गई',
    },
    slaMap: {
      nominal: 'समय पर',
      at_risk: 'देरी की संभावना',
      breach_likely: 'अतिदेय जोखिम',
    },
    extractingMsg: 'आपकी शिकायत पढ़कर विवरण तैयार किया जा रहा है…',
    welcomeMsg: 'हिन्दी, मराठी या अंग्रेज़ी में अपनी नागरिक समस्या बताएं। भेजने से पहले आप उसे जांच सकेंगे।',
    draftReadyMsg: 'कृपया दाईं ओर दिया विवरण जांचें और तैयार होने पर पुष्टि करें।',
    fileAnotherBtn: 'नई शिकायत दर्ज करें',
  },
  mr: {
    brandSub: 'सार्वजनिक तक्रार पोर्टल',
    navCitizen: 'नागरिक पोर्टल',
    navOfficer: 'अधिकारी रांग',
    navIncidents: 'एकत्रित तक्रारी',
    navTraces: 'क्रियाकलाप नोंद',
    navData: 'डेटासेट',
    officerPortalBtn: 'अधिकारी लॉगिन',
    fileComplaintBtn: 'तक्रार नोंदवा',
    logoutBtn: 'लॉग आउट',
    heroTitle: 'तुमची समस्या आम्हाला सांगा',
    heroSubtitle: 'मराठी, हिन्दी किंवा इंग्रजीत लिहा किंवा बोला. पाठवण्यापूर्वी तुम्ही सर्व तपशील तपासू शकता.',
    intakeHeading: 'नवीन तक्रार',
    complaintLabel: 'तुमची तक्रार लिहा किंवा बोला',
    complaintLabelLive: 'ऐकत आहोत — शब्द खाली थेट दिसत आहेत',
    complaintPlaceholder: 'उदाहरण: नांदेड प्रभाग २ शिवाजीनगर चौकातील स्ट्रीट लाईट बंद आहे…',
    namePlaceholder: 'तुमचे नाव (ऐच्छिक — संवेदनशील प्रकरणात गुप्त ठेवले जाईल)',
    contactPlaceholder: 'मोबाईल किंवा ईमेल (ऐच्छिक)',
    speakBtn: 'बोलून लिहा',
    transcribingBtn: 'मजकूर तयार होतोय…',
    stopSpeakingBtn: 'बोलणे थांबवा',
    stopTranscribeBtn: 'थांबवा व बदला',
    analyzeBtn: 'तपशील तपासा',
    analyzingBtn: 'तयार होत आहे…',
    clearBtn: 'साफ करा',
    listeningHint: 'बोललेले शब्द वर थेट दिसत आहेत. झाल्यावर थांबवा दाबा व तपासून घ्या.',
    recordingAudioHint: 'रेकॉर्डिंग सुरू आहे… मजकुरात रूपांतर करण्यासाठी थांबवा दाबा.',
    transcribingHint: 'तुमचा आवाज मजकुरात रूपांतरित करत आहोत जेणेकरून तुम्ही आधी वाचू शकाल…',
    voiceReadyHint: 'आवाज वर मजकुरात आला आहे. आवश्यक असल्यास बदला आणि तपशील तपासा दाबा.',
    sampleLabel: 'उदाहरण पहा:',
    draftHeading: 'पाठवण्यापूर्वी तक्रार तपासा',
    draftSub: 'कोणताही तपशील चुकीचा वाटल्यास खाली बदला.',
    draftEmptyTitle: 'हे कसे कार्य करते',
    draftEmptyBody: 'डाव्या बाजूला तुमची तक्रार लिहा किंवा बोला. तुम्ही पुष्टी केल्याशिवाय तक्रार नोंदवली जाणार नाही.',
    safeguardTitle: 'नागरिक सुरक्षा',
    safeguard1: 'प्रत्येक तक्रारीला वेगळा संदर्भ क्रमांक आणि खाजगी ट्रॅकिंग कोड मिळतो.',
    safeguard2: 'लाच, छळ किंवा सुरक्षेच्या तक्रारीत तुमचे नाव गुप्त ठेवून वरिष्ठ अधिकाऱ्याकडे पाठवले जाते.',
    safeguard3: 'केवळ तुमच्या खाजगी ट्रॅकिंग कोडनेच तुमची तक्रार पाहता येते.',
    privateNoticeTitle: 'गोपनीय अधिकारी तपासणी सक्रिय',
    privateNoticeBody: 'तुमचे नाव आणि संपर्क गुप्त ठेवले जातील आणि वरिष्ठ अधिकारी याची स्वतः दखल घेतील.',
    unknownFieldsTitle: 'कृपया राहिलेला तपशील निवडा',
    unknownFieldsBody: 'काही तपशील स्पष्ट ओळखता आले नाहीत. कृपया खालील यादीतून निवडा किंवा अधिकारी तपासणीसाठी पाठवा.',
    categoryLabel: 'समस्येचा प्रकार',
    selectCategoryPlaceholder: '— प्रकार निवडा —',
    talukaLabel: 'तालुका / परिसर',
    selectTalukaPlaceholder: '— तालुका निवडा —',
    urgencyLabel: 'तातडी',
    landmarkLabel: 'ठिकाण / प्रभाग',
    descriptionLabel: 'समस्येचा सारांश',
    missingDetailsLabel: 'उपयुक्त अतिरिक्त माहिती',
    confirmSubmitBtn: 'पुष्टी करा व पाठवा',
    submittingBtn: 'पाठवत आहे…',
    discardBtn: 'रद्द करा',
    receiptTitle: 'तक्रार नोंदवली गेली',
    receiptSaveCodeNote: 'दोन्ही क्रमांक जतन करून ठेवा — स्थिती पाहण्यासाठी खाजगी ट्रॅकिंग कोड आवश्यक आहे.',
    refNumberLabel: 'संदर्भ क्रमांक',
    trackingCodeLabel: 'खाजगी ट्रॅकिंग कोड',
    copyBtn: 'कॉपी करा',
    copiedBtn: 'कॉपी झाले',
    departmentLabel: 'संबंधित विभाग',
    expectedTimelineLabel: 'अपेक्षित कालावधी',
    statusLabel: 'सध्याची स्थिती',
    daysWord: 'दिवस',
    trackHeading: 'माझी तक्रार ट्रॅक करा',
    trackSub: 'स्थिती पाहण्यासाठी किंवा तक्रार पुन्हा उघडण्यासाठी संदर्भ क्रमांक आणि खाजगी ट्रॅकिंग कोड टाका.',
    trackRefPlaceholder: 'संदर्भ उदा. GRV-2026-1007',
    trackCodePlaceholder: 'ट्रॅकिंग कोड उदा. JS-XXXX-XXXX',
    checkStatusBtn: 'स्थिती पहा',
    checkingBtn: 'तपासत आहे…',
    trackEmptyHint: 'तुमची तक्रार गोपनीय राहते आणि फक्त योग्य ट्रॅकिंग कोड टाकल्यावरच दिसते.',
    trackNotFound: 'या संदर्भ क्रमांक आणि ट्रॅकिंग कोडशी जुळणारी तक्रार सापडली नाही.',
    resolutionNoteLabel: 'अद्यतन नोंद',
    disputeLoggedLabel: 'पुन्हा उघडलेली तक्रार',
    confirmResolutionBtn: 'काम पूर्ण झाले',
    disputeReopenBtn: 'अजून दुरुस्त नाही — पुन्हा उघडा',
    confirmedThanks: 'धन्यवाद — समस्या सोडवल्याची तुम्ही पुष्टी केली आहे.',
    disputePrompt: 'काय बाकी आहे ते थोडक्यात लिहा:',
    disputePlaceholder: 'उदाहरण: स्ट्रीट लाईट आज रात्रीही बंद आहे.',
    submitDisputeBtn: 'पाठवा व पुन्हा उघडा',
    reopeningBtn: 'पुन्हा उघडत आहे…',
    cancelBtn: 'रद्द करा',
    urgencyLow: 'कमी',
    urgencyMedium: 'मध्यम',
    urgencyHigh: 'उच्च',
    urgencyCritical: 'तातडीचे',
    protectedLabel: 'गोपनीय प्रकरण',
    statusMap: {
      draft: 'मसुदा',
      open: 'खुली',
      auto_resolved: 'विभागाकडे पाठवली',
      human_review_hold: 'अधिकारी तपासणीखाली',
      in_progress: 'काम सुरू आहे',
      escalated: 'वरिष्ठ स्तरावर पाठवली',
      resolved: 'सोडवले गेले',
      disputed: 'पुन्हा उघडली',
    },
    slaMap: {
      nominal: 'वेळेवर',
      at_risk: 'विलंबाची शक्यता',
      breach_likely: 'मुदत उलटण्याचा धोका',
    },
    extractingMsg: 'तुमची तक्रार वाचून तपशील तयार करत आहोत…',
    welcomeMsg: 'मराठी, हिन्दी किंवा इंग्रजीत तुमची नागरी समस्या सांगा. पाठवण्यापूर्वी तुम्ही तपशील तपासू शकाल.',
    draftReadyMsg: 'कृपया उजव्या बाजूचा तपशील तपासा आणि तयार झाल्यावर पुष्टी करा.',
    fileAnotherBtn: 'नवीन तक्रार नोंदवा',
  },
};
