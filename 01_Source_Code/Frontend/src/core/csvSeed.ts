import type {
  DemoScenario,
  Department,
  GrievanceCategory,
  HistoricalGrievance,
  SupportedLanguage,
} from './types';

export const TALUKAS: string[] = [
  'Nanded',
  'Ardhapur',
  'Mudkhed',
  'Bhokar',
  'Umri',
  'Dharmabad',
  'Biloli',
  'Naigaon',
  'Mukhed',
  'Degloor',
  'Kandhar',
  'Loha',
  'Hadgaon',
  'Himayatnagar',
  'Kinwat',
  'Mahur',
];

export const SEED_DEPARTMENTS: Department[] = [
  {
    department_id: 'DEPT-01',
    department_name: 'Municipal Lighting & Electrical',
    head_officer: 'Shri Rajesh Deshmukh',
    talukas_covered: ['Nanded', 'Ardhapur', 'Mudkhed', 'Loha'],
    contact_email: 'lighting@nanded-civic.example',
    whatsapp_number: '+91-2462-210101',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-01/lighting',
    escalation_tier: 'Executive Engineer (Electrical)',
  },
  {
    department_id: 'DEPT-02',
    department_name: 'Water Supply & Pipeline Board',
    head_officer: 'Smt. Sunita Kulkarni',
    talukas_covered: ['Nanded', 'Biloli', 'Naigaon', 'Degloor'],
    contact_email: 'water@nanded-civic.example',
    whatsapp_number: '+91-2462-210102',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-02/water',
    escalation_tier: 'Superintending Engineer (Water Works)',
  },
  {
    department_id: 'DEPT-03',
    department_name: 'Solid Waste & Sanitation',
    head_officer: 'Shri Manoj Jadhav',
    talukas_covered: ['Nanded', 'Mukhed', 'Kandhar', 'Dharmabad'],
    contact_email: 'sanitation@nanded-civic.example',
    whatsapp_number: '+91-2462-210103',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-03/sanitation',
    escalation_tier: 'Health & Sanitation Officer',
  },
  {
    department_id: 'DEPT-04',
    department_name: 'Public Works & Roads',
    head_officer: 'Shri Vinayak Patil',
    talukas_covered: ['Bhokar', 'Umri', 'Hadgaon', 'Himayatnagar'],
    contact_email: 'pwd@nanded-civic.example',
    whatsapp_number: '+91-2462-210104',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-04/roads',
    escalation_tier: 'Chief Engineer (PWD)',
  },
  {
    department_id: 'DEPT-05',
    department_name: 'Drainage & Stormwater Systems',
    head_officer: 'Smt. Rekha Pawar',
    talukas_covered: ['Nanded', 'Ardhapur', 'Loha', 'Kandhar'],
    contact_email: 'drainage@nanded-civic.example',
    whatsapp_number: '+91-2462-210105',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-05/drainage',
    escalation_tier: 'Deputy Engineer (Drainage)',
  },
  {
    department_id: 'DEPT-06',
    department_name: 'District Public Health',
    head_officer: 'Dr. Ashok More',
    talukas_covered: ['Kinwat', 'Mahur', 'Hadgaon', 'Nanded'],
    contact_email: 'health@nanded-civic.example',
    whatsapp_number: '+91-2462-210106',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-06/health',
    escalation_tier: 'District Health Officer',
  },
  {
    department_id: 'DEPT-07',
    department_name: 'Women & Child Safety Cell',
    head_officer: 'Smt. Priya Joshi',
    talukas_covered: [...TALUKAS],
    contact_email: 'wcd-safety@nanded-civic.example',
    whatsapp_number: '+91-2462-210107',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-07/wcd-safety',
    escalation_tier: 'District Protection Officer (Confidential)',
  },
  {
    department_id: 'DEPT-08',
    department_name: 'Vigilance & Anti-Corruption Bureau',
    head_officer: 'Shri Sandeep Gokhale',
    talukas_covered: [...TALUKAS],
    contact_email: 'vigilance@nanded-civic.example',
    whatsapp_number: '+91-2462-210108',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-08/vigilance',
    escalation_tier: 'Additional District Collector (Confidential)',
  },
  {
    department_id: 'DEPT-09',
    department_name: 'Electricity Distribution (Rural & Urban)',
    head_officer: 'Shri Nitin Shinde',
    talukas_covered: ['Degloor', 'Mukhed', 'Biloli', 'Dharmabad'],
    contact_email: 'power@nanded-civic.example',
    whatsapp_number: '+91-2462-210109',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-09/power',
    escalation_tier: 'Circle Superintendent (Power)',
  },
  {
    department_id: 'DEPT-10',
    department_name: 'Primary Education & Schools',
    head_officer: 'Smt. Vandana Chavan',
    talukas_covered: ['Kinwat', 'Mahur', 'Himayatnagar', 'Bhokar'],
    contact_email: 'education@nanded-civic.example',
    whatsapp_number: '+91-2462-210110',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-10/education',
    escalation_tier: 'District Education Officer',
  },
  {
    department_id: 'DEPT-11',
    department_name: 'Revenue & Land Records',
    head_officer: 'Shri Hemant Sawant',
    talukas_covered: ['Nanded', 'Mudkhed', 'Umri', 'Naigaon'],
    contact_email: 'revenue@nanded-civic.example',
    whatsapp_number: '+91-2462-210111',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-11/revenue',
    escalation_tier: 'Sub-Divisional Officer (Revenue)',
  },
  {
    department_id: 'DEPT-12',
    department_name: 'Agriculture & Irrigation',
    head_officer: 'Shri Ganesh Rathod',
    talukas_covered: ['Hadgaon', 'Ardhapur', 'Bhokar', 'Biloli'],
    contact_email: 'agri@nanded-civic.example',
    whatsapp_number: '+91-2462-210112',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-12/agri',
    escalation_tier: 'District Agriculture Officer',
  },
  {
    department_id: 'DEPT-13',
    department_name: 'Food & Civil Supplies (PDS)',
    head_officer: 'Smt. Meera Gaikwad',
    talukas_covered: ['Kandhar', 'Loha', 'Mukhed', 'Degloor'],
    contact_email: 'pds@nanded-civic.example',
    whatsapp_number: '+91-2462-210113',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-13/pds',
    escalation_tier: 'District Supply Officer',
  },
  {
    department_id: 'DEPT-14',
    department_name: 'Public Transport & Traffic',
    head_officer: 'Shri Kiran Kale',
    talukas_covered: ['Nanded', 'Ardhapur', 'Loha', 'Dharmabad'],
    contact_email: 'transport@nanded-civic.example',
    whatsapp_number: '+91-2462-210114',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-14/transport',
    escalation_tier: 'Regional Transport Officer',
  },
  {
    department_id: 'DEPT-15',
    department_name: 'Social Welfare & Pension Cell',
    head_officer: 'Smt. Kavita Bhalerao',
    talukas_covered: ['Kinwat', 'Mahur', 'Himayatnagar', 'Umri'],
    contact_email: 'welfare@nanded-civic.example',
    whatsapp_number: '+91-2462-210115',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-15/welfare',
    escalation_tier: 'Social Welfare Officer',
  },
  {
    department_id: 'DEPT-16',
    department_name: 'Municipal Property Tax & Permits',
    head_officer: 'Shri Amitabh Rao',
    talukas_covered: ['Nanded', 'Mudkhed', 'Naigaon', 'Kandhar'],
    contact_email: 'tax@nanded-civic.example',
    whatsapp_number: '+91-2462-210116',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-16/tax',
    escalation_tier: 'Assessor & Collector',
  },
  {
    department_id: 'DEPT-17',
    department_name: 'Animal Husbandry & Stray Control',
    head_officer: 'Dr. Rohit Bansode',
    talukas_covered: ['Bhokar', 'Biloli', 'Mukhed', 'Hadgaon'],
    contact_email: 'animal@nanded-civic.example',
    whatsapp_number: '+91-2462-210117',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-17/animal',
    escalation_tier: 'District Veterinary Officer',
  },
  {
    department_id: 'DEPT-18',
    department_name: 'Forest & Environment Protection',
    head_officer: 'Smt. Anjali Thorat',
    talukas_covered: ['Kinwat', 'Mahur', 'Himayatnagar', 'Bhokar'],
    contact_email: 'environment@nanded-civic.example',
    whatsapp_number: '+91-2462-210118',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-18/environment',
    escalation_tier: 'Divisional Forest Officer',
  },
  {
    department_id: 'DEPT-19',
    department_name: 'Citizen Certificate & e-Seva Kendra',
    head_officer: 'Shri Deepak Sonawane',
    talukas_covered: [...TALUKAS],
    contact_email: 'eseva@nanded-civic.example',
    whatsapp_number: '+91-2462-210119',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-19/eseva',
    escalation_tier: 'District e-Governance Manager',
  },
  {
    department_id: 'DEPT-20',
    department_name: 'Law, Order & Emergency Grievance Cell',
    head_officer: 'Shri Vikram Salunkhe',
    talukas_covered: [...TALUKAS],
    contact_email: 'emergency@nanded-civic.example',
    whatsapp_number: '+91-2462-210120',
    webhook_endpoint: 'https://api.mock-civic.local/webhooks/dept-20/emergency',
    escalation_tier: 'Resident Deputy Collector (Confidential)',
  },
];

export const SEED_CATEGORIES: GrievanceCategory[] = [
  {
    category_id: 'CAT-01',
    category_name: 'Street Lighting',
    subcategory: 'Non-Functional Streetlight',
    department_id: 'DEPT-01',
    default_assignee: 'Ward Electrical Technician',
    sla_days: 3,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Broken, flickering, or unlit LED streetlights along public roads or lanes.',
  },
  {
    category_id: 'CAT-02',
    category_name: 'Street Lighting',
    subcategory: 'Exposed Electrical Wire',
    department_id: 'DEPT-01',
    default_assignee: 'Emergency Line Inspector',
    sla_days: 1,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Live hanging cables or open junction boxes creating electrocution hazard.',
  },
  {
    category_id: 'CAT-03',
    category_name: 'Water Supply',
    subcategory: 'Pipeline Leakage',
    department_id: 'DEPT-02',
    default_assignee: 'Junior Engineer (Water)',
    sla_days: 2,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Burst main pipeline, valve leakage, or water wastage on public street.',
  },
  {
    category_id: 'CAT-04',
    category_name: 'Water Supply',
    subcategory: 'No Water / Low Pressure',
    department_id: 'DEPT-02',
    default_assignee: 'Area Valve Operator',
    sla_days: 2,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Delayed water supply schedule, dry taps, or insufficient pressure.',
  },
  {
    category_id: 'CAT-05',
    category_name: 'Water Supply',
    subcategory: 'Contaminated Drinking Water',
    department_id: 'DEPT-02',
    default_assignee: 'Water Quality Chemist',
    sla_days: 1,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Muddy, foul-smelling, or sewage-mixed tap water supply.',
  },
  {
    category_id: 'CAT-06',
    category_name: 'Sanitation',
    subcategory: 'Missed Garbage Collection',
    department_id: 'DEPT-03',
    default_assignee: 'Sanitary Supervisor',
    sla_days: 2,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Overflowing community bin or missed door-to-door collection van.',
  },
  {
    category_id: 'CAT-07',
    category_name: 'Sanitation',
    subcategory: 'Illegal Dumping / Debris',
    department_id: 'DEPT-03',
    default_assignee: 'Ward Sanitation Inspector',
    sla_days: 4,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Construction rubble or bulk waste dumped on public land.',
  },
  {
    category_id: 'CAT-08',
    category_name: 'Roads & Infrastructure',
    subcategory: 'Potholes / Damaged Road',
    department_id: 'DEPT-04',
    default_assignee: 'Assistant Engineer (Roads)',
    sla_days: 7,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Large potholes, broken asphalt, or waterlogged cratered road stretch.',
  },
  {
    category_id: 'CAT-09',
    category_name: 'Roads & Infrastructure',
    subcategory: 'Footpath Encroachment',
    department_id: 'DEPT-04',
    default_assignee: 'Anti-Encroachment Officer',
    sla_days: 5,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Obstruction blocking pedestrian walkways or market access.',
  },
  {
    category_id: 'CAT-10',
    category_name: 'Drainage & Sewage',
    subcategory: 'Blocked Storm Drain',
    department_id: 'DEPT-05',
    default_assignee: 'Drainage Desilting Crew Lead',
    sla_days: 3,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Clogged roadside gutter or overflowing manhole causing water stagnation.',
  },
  {
    category_id: 'CAT-11',
    category_name: 'Drainage & Sewage',
    subcategory: 'Missing Manhole Cover',
    department_id: 'DEPT-05',
    default_assignee: 'Emergency Civil Crew',
    sla_days: 1,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Open or broken chamber slab posing severe fall risk.',
  },
  {
    category_id: 'CAT-12',
    category_name: 'Public Health',
    subcategory: 'Medicine Shortage at PHC',
    department_id: 'DEPT-06',
    default_assignee: 'PHC Medical Officer',
    sla_days: 2,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Essential generic medicines or vaccines unavailable at local clinic.',
  },
  {
    category_id: 'CAT-13',
    category_name: 'Public Health',
    subcategory: 'Mosquito Fogging Request',
    department_id: 'DEPT-06',
    default_assignee: 'Vector Control Officer',
    sla_days: 3,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Request for fogging or anti-larval spraying due to mosquito breeding.',
  },
  {
    category_id: 'CAT-14',
    category_name: 'Women & Child Safety',
    subcategory: 'Harassment / Unsafe Zone',
    department_id: 'DEPT-07',
    default_assignee: 'Protection Officer (Human Review)',
    sla_days: 1,
    is_sensitive: true,
    identity_hidden: true,
    auto_resolve_allowed: false,
    description: 'Reports of harassment, stalking, or acute safety threat to women or minors.',
  },
  {
    category_id: 'CAT-15',
    category_name: 'Women & Child Safety',
    subcategory: 'Domestic Violence / Child Labor',
    department_id: 'DEPT-07',
    default_assignee: 'Childline & WCD Officer',
    sla_days: 1,
    is_sensitive: true,
    identity_hidden: true,
    auto_resolve_allowed: false,
    description: 'Confidential complaint involving abuse, neglect, or illegal child labor.',
  },
  {
    category_id: 'CAT-16',
    category_name: 'Vigilance & Corruption',
    subcategory: 'Bribery / Extortion Allegation',
    department_id: 'DEPT-08',
    default_assignee: 'Vigilance Inquiry Officer',
    sla_days: 3,
    is_sensitive: true,
    identity_hidden: true,
    auto_resolve_allowed: false,
    description: 'Alleged bribe demand, unauthorized fee, or misuse of official position.',
  },
  {
    category_id: 'CAT-17',
    category_name: 'Vigilance & Corruption',
    subcategory: 'Tender / Fund Misappropriation',
    department_id: 'DEPT-08',
    default_assignee: 'Senior Audit Officer',
    sla_days: 7,
    is_sensitive: true,
    identity_hidden: true,
    auto_resolve_allowed: false,
    description: 'Suspected fraud, ghost beneficiary billing, or substandard contractor work.',
  },
  {
    category_id: 'CAT-18',
    category_name: 'Electricity Supply',
    subcategory: 'Transformer Failure / Outage',
    department_id: 'DEPT-09',
    default_assignee: 'Substation Junior Engineer',
    sla_days: 2,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Unscheduled feeder outage or damaged distribution transformer.',
  },
  {
    category_id: 'CAT-19',
    category_name: 'Electricity Supply',
    subcategory: 'Billing Discrepancy',
    department_id: 'DEPT-09',
    default_assignee: 'Revenue Billing Clerk',
    sla_days: 5,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Inflated meter reading, duplicate billing, or incorrect tariff slab.',
  },
  {
    category_id: 'CAT-20',
    category_name: 'Education',
    subcategory: 'Teacher Absence / Mid-Day Meal',
    department_id: 'DEPT-10',
    default_assignee: 'Block Education Officer',
    sla_days: 4,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Irregular teacher attendance or poor mid-day meal quality in school.',
  },
  {
    category_id: 'CAT-21',
    category_name: 'Revenue & Land',
    subcategory: '7/12 Extract / Mutation Delay',
    department_id: 'DEPT-11',
    default_assignee: 'Talathi / Circle Officer',
    sla_days: 10,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Delayed land mutation record update or clerical correction in 7/12.',
  },
  {
    category_id: 'CAT-22',
    category_name: 'Agriculture',
    subcategory: 'Crop Insurance / Canal Water',
    department_id: 'DEPT-12',
    default_assignee: 'Taluka Agriculture Officer',
    sla_days: 7,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Pending PMFBY crop loss survey or irregular irrigation canal release.',
  },
  {
    category_id: 'CAT-23',
    category_name: 'Food & Civil Supplies',
    subcategory: 'Ration Shop Shortage / Overcharging',
    department_id: 'DEPT-13',
    default_assignee: 'Supply Inspector',
    sla_days: 3,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Denied ration quota, faulty e-PoS weighing, or overpricing at FPS.',
  },
  {
    category_id: 'CAT-24',
    category_name: 'Transport & Traffic',
    subcategory: 'Broken Traffic Signal / Bus Stop',
    department_id: 'DEPT-14',
    default_assignee: 'Traffic Signal Engineer',
    sla_days: 3,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Non-working junction signal or damaged public transit shelter.',
  },
  {
    category_id: 'CAT-25',
    category_name: 'Social Welfare',
    subcategory: 'Pension Disbursement Delay',
    department_id: 'DEPT-15',
    default_assignee: 'Welfare Scheme Officer',
    sla_days: 7,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Delayed senior citizen, widow, or disability monthly pension credit.',
  },
  {
    category_id: 'CAT-26',
    category_name: 'Property Tax',
    subcategory: 'Assessment Receipt Correction',
    department_id: 'DEPT-16',
    default_assignee: 'Tax Assessment Clerk',
    sla_days: 5,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Online payment not reflected on tax receipt or name typo fix.',
  },
  {
    category_id: 'CAT-27',
    category_name: 'Animal Control',
    subcategory: 'Stray Cattle / Dog Menace',
    department_id: 'DEPT-17',
    default_assignee: 'Animal Rescue Squad Lead',
    sla_days: 3,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Aggressive stray dogs or cattle obstructing highways and residential lanes.',
  },
  {
    category_id: 'CAT-28',
    category_name: 'Environment',
    subcategory: 'Illegal Tree Cutting / Burning',
    department_id: 'DEPT-18',
    default_assignee: 'Range Forest Officer',
    sla_days: 4,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: false,
    description: 'Unauthorized tree felling or open waste burning causing heavy smoke.',
  },
  {
    category_id: 'CAT-29',
    category_name: 'Citizen Certificates',
    subcategory: 'Caste / Income Certificate Delay',
    department_id: 'DEPT-19',
    default_assignee: 'e-Seva Kendra Coordinator',
    sla_days: 5,
    is_sensitive: false,
    identity_hidden: false,
    auto_resolve_allowed: true,
    description: 'Status delay or document re-upload query on citizen certificate portal.',
  },
  {
    category_id: 'CAT-30',
    category_name: 'Discrimination & Rights',
    subcategory: 'Caste / Community Harassment',
    department_id: 'DEPT-20',
    default_assignee: 'Senior Grievance Magistrate',
    sla_days: 1,
    is_sensitive: true,
    identity_hidden: true,
    auto_resolve_allowed: false,
    description: 'Sensitive report of discrimination, intimidation, or threat to safety.',
  },
];

// Deterministic PRNG (Mulberry32) so all 800 rows are reproducible across restarts
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMPLAINT_TEMPLATES: Record<
  string,
  { en: string[]; hi: string[]; mr: string[]; resolution: string[] }
> = {
  'CAT-01': {
    en: [
      'Two LED streetlights near {loc} have been off for 4 nights making the lane completely dark.',
      'Streetlight pole #{num} opposite the bus stand in {loc} keeps flickering and went dead yesterday.',
    ],
    hi: [
      '{loc} में मुख्य सड़क की स्ट्रीट लाइट पिछले तीन दिनों से बंद है, रात में चलना मुश्किल है।',
      '{loc} बाजार रोड पर पोल नंबर {num} का बल्ब खराब हो गया है।',
    ],
    mr: [
      '{loc} येथील मुख्य रस्त्यावरील स्ट्रीट लाईट ४ दिवसांपासून बंद आहे, रात्री अंधार होतो.',
      '{loc} बस स्टँडजवळील खांब क्रमांक {num} चा दिवा बंद पडला आहे.',
    ],
    resolution: [
      'LED luminaire and photocell relay replaced by ward electrical crew; lighting restored.',
      'Fuse repaired at feeder box and timer schedule calibrated; verified lit at night.',
    ],
  },
  'CAT-03': {
    en: [
      'Major drinking water pipeline burst near {loc} leaking heavily onto the road since morning.',
      'Underground water line joint broken outside lane {num} in {loc}; continuous water wastage.',
    ],
    hi: [
      '{loc} में मुख्य पानी की पाइपलाइन फट गई है और सड़क पर भारी पानी बह रहा है।',
      '{loc} गली नंबर {num} के पास पाइप लीकेज से सुबह से पानी बर्बाद हो रहा है।',
    ],
    mr: [
      '{loc} येथे पिण्याच्या पाण्याची मुख्य पाईपलाईन फुटली असून रस्त्यावर मोठ्या प्रमाणात पाणी वाहत आहे.',
      '{loc} मधील गल्ली क्रमांक {num} जवळ पाईप लाईन लीक झाल्यामुळे पाणी वाया जात आहे.',
    ],
    resolution: [
      'Supply valve isolated, ruptured 150mm CI pipe section replaced with collar clamp, pressure tested.',
      'Repair squad sealed leaking flange joint and sanitized surrounding line.',
    ],
  },
  'CAT-04': {
    en: [
      'No municipal water supply received in {loc} for the past 48 hours despite scheduled morning timing.',
      'Very low tap pressure in {loc} Ward {num}; overhead tanks remain empty.',
    ],
    hi: [
      '{loc} में पिछले दो दिनों से नल में पानी नहीं आ रहा है, लोग परेशान हैं।',
      '{loc} वार्ड {num} में पानी का प्रेशर बहुत कम है।',
    ],
    mr: [
      '{loc} मध्ये मागील दोन दिवसांपासून नळाला पाणी आलेले नाही, कृपया त्वरित पुरवठा सुरू करावा.',
      '{loc} प्रभाग {num} मध्ये पाण्याचा दाब अत्यंत कमी आहे.',
    ],
    resolution: [
      'Air-lock cleared from distribution line and pump runtime extended by 90 minutes.',
      'Valve timing adjusted to balance tail-end pressure; confirmed normal supply.',
    ],
  },
  'CAT-06': {
    en: [
      'Garbage collection truck has not visited {loc} for 3 days; waste piling up near corner.',
      'Community dustbin overflowing outside market gate in {loc} creating foul smell.',
    ],
    hi: [
      '{loc} में कचरा गाड़ी तीन दिन से नहीं आई है, गली में बदबू फैल रही है।',
      '{loc} चौक पर कूड़ेदान भर गया है और कचरा बाहर फैल गया है।',
    ],
    mr: [
      '{loc} येथे तीन दिवसांपासून कचरा गाडी आलेली नाही, परिसरात दुर्गंधी पसरली आहे.',
      '{loc} चौकातील कचराकुंडी ओव्हरफ्लो झाली असून तातडीने सफाई करावी.',
    ],
    resolution: [
      'Extra tipper dispatched, accumulated waste cleared, bleaching powder dusted around bin.',
      'Missed route supervisor notified and daily GPS collection schedule verified.',
    ],
  },
  'CAT-08': {
    en: [
      'Deep potholes on the main approach road at {loc} causing two-wheeler skids every day.',
      'Asphalt completely washed away near bridge turn in {loc}; urgent patching needed.',
    ],
    hi: [
      '{loc} की मुख्य सड़क पर बड़े गड्ढे हो गए हैं, वाहन चालकों को दुर्घटना का खतरा है।',
      '{loc} पुल के पास सड़क टूट गई है, तुरंत मरम्मत कराई जाए।',
    ],
    mr: [
      '{loc} येथील मुख्य रस्त्यावर मोठमोठे खड्डे पडले आहेत, अपघाताची शक्यता आहे.',
      '{loc} पुलाजवळील रस्ता पूर्णपणे खराब झाला असून तातडीने डांबरीकरण करावे.',
    ],
    resolution: [
      'Cold-mix patch work executed over 45 sq m stretch; road leveling completed.',
      'Work order issued under monsoon repair head; gravel base and bituminous coat laid.',
    ],
  },
  'CAT-10': {
    en: [
      'Stormwater drain choked near {loc}; dirty sewage water backing up onto the footpath.',
      'Manhole overflowing outside school lane in {loc} since heavy rain last night.',
    ],
    hi: [
      '{loc} में नाली जाम हो गई है और गंदा पानी सड़क पर भर रहा है।',
      '{loc} स्कूल के पास मेनहोल ओवरफ्लो हो रहा है।',
    ],
    mr: [
      '{loc} येथील नाली तुंबल्यामुळे सांडपाणी रस्त्यावर येत आहे.',
      '{loc} शाळेजवळील चेंबर ओव्हरफ्लो होत असून त्वरित स्वच्छता करावी.',
    ],
    resolution: [
      'Suction jetting machine cleared silt blockage and restored free drainage flow.',
      'Chamber desilted by sanitation crew; slab resealed and disinfected.',
    ],
  },
  'CAT-14': {
    en: [
      'Confidential safety report: repeated verbal harassment near the bus depot lane in {loc} after 8 pm.',
      'Unsafe poorly lit alley near {loc} college where groups harass commuting women daily.',
    ],
    hi: [
      'गोपनीय शिकायत: {loc} बस डिपो के पास शाम को महिलाओं के साथ छेड़छाड़ की घटनाएं हो रही हैं।',
      '{loc} कॉलेज रोड पर सुरक्षा की कमी है, तुरंत कार्रवाई हो।',
    ],
    mr: [
      'गोपनीय तक्रार: {loc} बस डेपो परिसरात संध्याकाळी महिलांना त्रास दिला जात आहे, कृपया नाव गुप्त ठेवावे.',
      '{loc} कॉलेज रोडवरील असुरक्षित परिसरात त्वरित गस्त सुरू करावी.',
    ],
    resolution: [
      'Referred confidentially to Protection Officer & Police Patrol; evening patrol deployed and complainant identity masked.',
      'Human committee reviewed case, CCTV survey sanctioned, identity kept strictly anonymized.',
    ],
  },
  'CAT-16': {
    en: [
      'Confidential vigilance complaint: clerk at local office in {loc} demanded an extra fee to issue a routine document.',
      'Suspected bribery demand during permit verification at {loc}; requesting anonymous inquiry.',
    ],
    hi: [
      'गोपनीय शिकायत: {loc} कार्यालय में प्रमाण पत्र के लिए अतिरिक्त पैसे की मांग की गई।',
      '{loc} में लाइसेंस सत्यापन के नाम पर रिश्वत मांगने की शिकायत, मेरी पहचान गुप्त रखें।',
    ],
    mr: [
      'गोपनीय तक्रार: {loc} कार्यालयात कागदपत्र मंजुरीसाठी पैशांची मागणी करण्यात आली आहे, नाव उघड करू नये.',
      '{loc} मध्ये परवान्यासाठी लाच मागितली जात आहे, वरिष्ठ अधिकाऱ्यांनी चौकशी करावी.',
    ],
    resolution: [
      'Escalated directly to Vigilance & Additional Collector; sworn confidential inquiry initiated under protected whistleblower protocol.',
      'Human officer audit opened; zero auto-close applied; departmental explanation sought.',
    ],
  },
  'CAT-18': {
    en: [
      'Frequent power cuts and low voltage in {loc} damaging household appliances since 2 days.',
      'Distribution transformer sparking near {loc} substation; immediate shutdown inspection needed.',
    ],
    hi: [
      '{loc} में दो दिन से बार-बार बिजली जा रही है और वोल्टेज बहुत कम है।',
      '{loc} ट्रांसफार्मर से चिंगारी निकल रही है, तुरंत सुधारें।',
    ],
    mr: [
      '{loc} मध्ये दोन दिवसांपासून वीज पुरवठा वारंवार खंडित होत आहे.',
      '{loc} येथील ट्रान्सफॉर्मरमधून ठिणग्या निघत आहेत, तातडीने दुरुस्ती करावी.',
    ],
    resolution: [
      'HT fuse element and oil bushing replaced; load balanced across phases.',
      'Feeder breaker reset and loose jumper tightened by substation team.',
    ],
  },
  'CAT-29': {
    en: [
      'Income certificate application submitted 12 days ago at {loc} e-Seva Kendra is still pending verification.',
      'Status check requested for caste certificate correction filed in {loc}.',
    ],
    hi: [
      '{loc} ई-सेवा केंद्र में आय प्रमाण पत्र का आवेदन 12 दिनों से लंबित है।',
      '{loc} में जाति प्रमाण पत्र सुधार की स्थिति जाननी है।',
    ],
    mr: [
      '{loc} ई-सेवा केंद्रातील उत्पन्नाचा दाखला १२ दिवसांपासून प्रलंबित आहे.',
      '{loc} येथील जात प्रमाणपत्र दुरुस्ती अर्जाची स्थिती कळवावी.',
    ],
    resolution: [
      'Document verification cleared on MahaOnline queue and signed certificate link sent via SMS.',
      'Typographical correction applied and updated download token issued.',
    ],
  },
};

const FEEDBACK_POOL: Record<SupportedLanguage, string[]> = {
  en: [
    'Resolved promptly and team confirmed by phone.',
    'Thank you, issue was fixed within the promised timeline.',
    'Slightly delayed but properly repaired at the site.',
    'Needs better follow-up communication, glad it is resolved.',
  ],
  hi: [
    'समय पर समस्या का समाधान हुआ, धन्यवाद।',
    'टीम ने अच्छा काम किया और तुरंत मरम्मत कराई।',
    'थोड़ी देरी हुई लेकिन काम पूरा हो गया।',
  ],
  mr: [
    'वेळेवर कार्यवाही झाली, धन्यवाद.',
    'कर्मचाऱ्यांनी तातडीने समस्या सोडवली.',
    'काम चांगले झाले, पाठपुराव्याबद्दल आभार.',
  ],
};

let cachedHistory: HistoricalGrievance[] | null = null;

export function generateHistoricalGrievances(count = 800): HistoricalGrievance[] {
  if (cachedHistory && cachedHistory.length === count) return cachedHistory;
  const rng = createRng(4042026);
  const langs: SupportedLanguage[] = ['en', 'en', 'hi', 'mr', 'en', 'mr', 'hi'];
  const templateCatIds = Object.keys(COMPLAINT_TEMPLATES);
  const baseTime = Date.parse('2026-11-20T10:00:00Z');
  const rows: HistoricalGrievance[] = [];

  for (let i = 0; i < count; i++) {
    // Distribute heavily across template categories for strong RAG hits, and also cover all 30 categories
    const cat =
      i % 5 === 0
        ? SEED_CATEGORIES[Math.floor(rng() * SEED_CATEGORIES.length)]
        : SEED_CATEGORIES.find(
            (c) => c.category_id === templateCatIds[i % templateCatIds.length],
          ) ?? SEED_CATEGORIES[0];

    const taluka = TALUKAS[Math.floor(rng() * TALUKAS.length)];
    const lang = langs[Math.floor(rng() * langs.length)];
    const tpl =
      COMPLAINT_TEMPLATES[cat.category_id] ?? COMPLAINT_TEMPLATES['CAT-01'];

    const pool = tpl[lang] ?? tpl.en;
    const raw = pool[Math.floor(rng() * pool.length)];
    const wardNum = 1 + Math.floor(rng() * 18);
    const complaint_text = raw
      .replace('{loc}', `${taluka} Ward ${wardNum}`)
      .replace('{num}', String(wardNum * 3 + (i % 7)));

    const resolution_summary =
      tpl.resolution[Math.floor(rng() * tpl.resolution.length)];

    // Realistic SLA duration pattern: most resolve near SLA, ~18% run slower
    const slaHours = cat.sla_days * 24;
    const varianceFactor = rng() < 0.18 ? 1.15 + rng() * 0.75 : 0.35 + rng() * 0.7;
    const resolution_hours = Math.max(4, Math.round(slaHours * varianceFactor));

    const daysAgo = 5 + Math.floor(rng() * 240);
    const submittedMs = baseTime - daysAgo * 86400 * 1000 - Math.floor(rng() * 36000000);
    const resolvedMs = submittedMs + resolution_hours * 3600 * 1000;

    const statusRoll = rng();
    const status: HistoricalGrievance['status'] =
      cat.is_sensitive || statusRoll > 0.88
        ? statusRoll > 0.94
          ? 'reopened'
          : 'escalated'
        : 'resolved';

    const satisfaction_score =
      status === 'resolved' ? 3 + Math.floor(rng() * 3) : 2 + Math.floor(rng() * 3);
    const feedbackList = FEEDBACK_POOL[lang];
    const citizen_feedback = feedbackList[Math.floor(rng() * feedbackList.length)];

    rows.push({
      case_id: `HIST-${String(i + 1).padStart(4, '0')}`,
      category_id: cat.category_id,
      department_id: cat.department_id,
      taluka,
      language: lang,
      complaint_text:
        tpl === COMPLAINT_TEMPLATES['CAT-01'] && cat.category_id !== 'CAT-01'
          ? `[${cat.category_name} - ${cat.subcategory}] Issue reported in ${taluka} Ward ${wardNum}: ${cat.description}`
          : complaint_text,
      resolution_summary,
      submitted_at: new Date(submittedMs).toISOString(),
      resolved_at: new Date(resolvedMs).toISOString(),
      resolution_hours,
      status,
      satisfaction_score,
      citizen_feedback,
    });
  }

  cachedHistory = rows;
  return rows;
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'scenario-routine',
    label: '1. Routine Streetlight',
    subtitle: 'Auto-resolved · English/Marathi',
    language: 'mr',
    text: 'नांदेड मधील प्रभाग ४, स्टेशन रोडजवळील खांब क्रमांक १२ चा LED स्ट्रीट लाईट गेल्या तीन दिवसांपासून बंद आहे. रात्री नागरिकांना चालताना त्रास होतो, कृपया दुरुस्त करा.',
    citizen_name: 'Ramesh Deshpande',
    citizen_contact: '+91-98220-11420',
    expected_outcome: 'High-confidence non-sensitive routine issue. Eligible for automated dispatch, webhook trigger, and fast auto-resolution.',
  },
  {
    id: 'scenario-sensitive',
    label: '2. Sensitive Bribery Case',
    subtitle: 'Human Review Hold · Identity Hidden',
    language: 'hi',
    text: 'गोपनीय शिकायत: देगलूर तहसील कार्यालय में मेरी जाति प्रमाण पत्र फाइल मंजूर करने के लिए एक कर्मचारी 2000 रुपये रिश्वत मांग रहा है। कृपया मेरा नाम और नंबर बिल्कुल गुप्त रखें।',
    citizen_name: 'Protected Citizen',
    citizen_contact: '+91-98220-88910',
    expected_outcome: 'Policy Gate flags is_sensitive=true and identity_hidden=true. Masks citizen identity (ANON-xxxx), blocks auto-close, routes strictly to Human Review Hold.',
  },
  {
    id: 'scenario-duplicate-sla',
    label: '3. Duplicate Water Burst',
    subtitle: 'Root Incident Cluster · SLA Alert',
    language: 'en',
    text: 'Major drinking water pipeline burst near Main Market Road in Nanded Ward 4. Heavy clean water flooding onto the road since morning, third leak report from our lane today.',
    citizen_name: 'Sneha Kulkarni',
    citizen_contact: '+91-98220-45201',
    expected_outcome: 'Clusters semantically with existing Nanded Ward 4 pipeline leak tickets under a shared Root Incident ID while keeping a unique GRV reference number and raising SLA escalation alert.',
  },
];

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function categoriesToCsv(categories: GrievanceCategory[]): string {
  const header = [
    'category_id',
    'category_name',
    'subcategory',
    'department_id',
    'default_assignee',
    'sla_days',
    'is_sensitive',
    'identity_hidden',
    'auto_resolve_allowed',
    'description',
  ].join(',');
  const lines = categories.map((c) =>
    [
      c.category_id,
      c.category_name,
      c.subcategory,
      c.department_id,
      c.default_assignee,
      c.sla_days,
      c.is_sensitive,
      c.identity_hidden,
      c.auto_resolve_allowed,
      c.description,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header, ...lines].join('\n');
}

export function departmentsToCsv(departments: Department[]): string {
  const header = [
    'department_id',
    'department_name',
    'head_officer',
    'talukas_covered',
    'contact_email',
    'whatsapp_number',
    'webhook_endpoint',
    'escalation_tier',
  ].join(',');
  const lines = departments.map((d) =>
    [
      d.department_id,
      d.department_name,
      d.head_officer,
      d.talukas_covered.join('|'),
      d.contact_email,
      d.whatsapp_number,
      d.webhook_endpoint,
      d.escalation_tier,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header, ...lines].join('\n');
}

export function historyToCsv(history: HistoricalGrievance[]): string {
  const header = [
    'case_id',
    'category_id',
    'department_id',
    'taluka',
    'language',
    'complaint_text',
    'resolution_summary',
    'submitted_at',
    'resolved_at',
    'resolution_hours',
    'status',
    'satisfaction_score',
    'citizen_feedback',
  ].join(',');
  const lines = history.map((h) =>
    [
      h.case_id,
      h.category_id,
      h.department_id,
      h.taluka,
      h.language,
      h.complaint_text,
      h.resolution_summary,
      h.submitted_at,
      h.resolved_at,
      h.resolution_hours,
      h.status,
      h.satisfaction_score,
      h.citizen_feedback,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header, ...lines].join('\n');
}
