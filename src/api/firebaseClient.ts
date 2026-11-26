/**
 * Firebase Firestore & Auth Data Client for BusinessAroundMe.
 * Replaces localStorage mocks with persistent Firestore collections and Google Sign-In.
 */
import {
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  writeBatch,
  serverTimestamp,
  increment,
  onSnapshot,
} from "firebase/firestore";
import {
  auth,
  db,
  googleProvider,
  OperationType,
  handleFirestoreError,
} from "@/firebase";

export const BOOTSTRAP_ADMIN_EMAIL = "edir.developer@gmail.com";

export interface User {
  id: string;
  full_name: string;
  email: string;
  role: "admin" | "business_owner" | "user";
  profile_photo_url?: string;
  can_manage_relationships?: boolean;
}

export interface Business {
  id: string;
  name: string;
  category: string;
  description: string;
  address: string;
  cep?: string;
  neighborhood: string;
  city: string;
  rating: number;
  reviews_count: number;
  price_level: "$" | "$$" | "$$$";
  is_verified: boolean;
  is_open: boolean;
  hours: string;
  phone: string;
  whatsapp: string;
  website: string;
  image_url: string;
  coordinates: { lat: number; lng: number };
  owner_id: string;
  status: "active" | "pending" | "suspended";
  tags: string[];
}

export interface Product {
  id: string;
  business_id: string;
  business_name: string;
  owner_id?: string;
  name: string;
  description: string;
  price: number;
  category: string;
  image_url?: string;
  in_stock: boolean;
}

export interface Service {
  id: string;
  business_id: string;
  business_name: string;
  owner_id?: string;
  name: string;
  description: string;
  price: number;
  duration: string;
  category: string;
  is_available: boolean;
}

export interface Review {
  id: string;
  business_id: string;
  business_name: string;
  user_id?: string;
  user_name: string;
  user_avatar?: string;
  rating: number;
  comment: string;
  created_at: string;
  likes: number;
  status?: "published" | "hidden";
}

export interface BusinessRelationship {
  id: string;
  source_business_id: string;
  source_business_name: string;
  target_business_id: string;
  target_business_name: string;
  relationship_type:
    | "Fornecedor"
    | "Parceiro Comercial"
    | "Afiliado"
    | "Prestador de Serviço"
    | "Ponto de Retirada";
  description: string;
  created_by?: string;
  created_at: string;
  status?: "active" | "inactive";
}

export interface Booking {
  id: string;
  service_id: string;
  service_name: string;
  business_id: string;
  business_name: string;
  business_owner_id: string;
  user_id: string;
  client_name: string;
  client_phone: string;
  booking_date: string;
  status: "pending" | "confirmed" | "cancelled";
}

export type BaseFontSizeOption = "normal" | "large" | "extra_large";

export interface SystemSettings {
  id: "system";
  platform_name: string;
  platform_tagline: string;
  support_email: string;
  support_whatsapp: string;
  maintenance_mode: boolean;
  default_city: string;
  default_lat: number;
  default_lng: number;
  default_search_radius_km: number;
  max_search_radius_km: number;
  default_map_zoom: number;
  auto_capture_gps: boolean;
  enable_cep_lookup: boolean;
  business_categories: string[];
  default_business_status: "active" | "pending";
  allow_public_business_registration: boolean;
  require_login_for_reviews: boolean;
  enable_b2b_relationships: boolean;
  enable_service_bookings: boolean;
  base_font_size: BaseFontSizeOption;
  primary_color: string;
  accent_color: string;
  updated_by: string;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  id: "system",
  platform_name: "BusinessAroundMe",
  platform_tagline: "Plataforma de Descoberta & Conexão de Negócios Locais",
  support_email: "contato@businessaroundme.com.br",
  support_whatsapp: "(11) 99999-0000",
  maintenance_mode: false,
  default_city: "São Paulo - SP",
  default_lat: -23.5615,
  default_lng: -46.682,
  default_search_radius_km: 5,
  max_search_radius_km: 25,
  default_map_zoom: 14,
  auto_capture_gps: true,
  enable_cep_lookup: true,
  business_categories: [
    "Alimentação & Café",
    "Tecnologia & Escritórios",
    "Flores & Decoração",
    "Serviços Automotivos",
    "Saúde & Pets",
    "Saúde & Bem-estar",
    "Varejo & Moda",
    "Educação & Cursos",
  ],
  default_business_status: "active",
  allow_public_business_registration: true,
  require_login_for_reviews: true,
  enable_b2b_relationships: true,
  enable_service_bookings: true,
  base_font_size: "large",
  primary_color: "#1e3a8a",
  accent_color: "#f97316",
  updated_by: "system",
};

// Sanitization & Blueprint Boundary Helpers
function clampStr(value: string | undefined | null, maxLen: number, fallback = ""): string {
  const cleaned = (value ?? fallback).trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 128);
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

function clampTags(tags: string[] | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .map((t) => clampStr(t, 50))
    .filter(Boolean)
    .slice(0, 10);
}

function isBootstrappedAdminAuth(fbUser: FirebaseUser | null = auth.currentUser): boolean {
  return Boolean(
    fbUser &&
      fbUser.email === BOOTSTRAP_ADMIN_EMAIL &&
      fbUser.emailVerified === true
  );
}

function sanitizeHexColor(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeCategories(categories: unknown): string[] {
  if (!Array.isArray(categories)) return [...DEFAULT_SYSTEM_SETTINGS.business_categories];
  const cleaned = Array.from(
    new Set(
      categories
        .map((c) => clampStr(typeof c === "string" ? c : "", 80))
        .filter(Boolean)
    )
  ).slice(0, 25);
  return cleaned.length > 0 ? cleaned : [...DEFAULT_SYSTEM_SETTINGS.business_categories];
}

function normalizeSystemSettings(raw: Record<string, any> | undefined | null): SystemSettings {
  const d = raw || {};
  const maxRadius = clampNum(
    d.max_search_radius_km,
    5,
    200,
    DEFAULT_SYSTEM_SETTINGS.max_search_radius_km
  );
  const defaultRadius = Math.min(
    maxRadius,
    clampNum(
      d.default_search_radius_km,
      1,
      100,
      DEFAULT_SYSTEM_SETTINGS.default_search_radius_km
    )
  );
  const fontSize: BaseFontSizeOption =
    d.base_font_size === "normal" ||
    d.base_font_size === "large" ||
    d.base_font_size === "extra_large"
      ? d.base_font_size
      : DEFAULT_SYSTEM_SETTINGS.base_font_size;

  return {
    id: "system",
    platform_name: clampStr(d.platform_name, 80, DEFAULT_SYSTEM_SETTINGS.platform_name) || DEFAULT_SYSTEM_SETTINGS.platform_name,
    platform_tagline: clampStr(d.platform_tagline, 140, DEFAULT_SYSTEM_SETTINGS.platform_tagline),
    support_email: clampStr(d.support_email, 200, DEFAULT_SYSTEM_SETTINGS.support_email),
    support_whatsapp: clampStr(d.support_whatsapp, 40, DEFAULT_SYSTEM_SETTINGS.support_whatsapp),
    maintenance_mode:
      d.maintenance_mode !== undefined
        ? Boolean(d.maintenance_mode)
        : DEFAULT_SYSTEM_SETTINGS.maintenance_mode,
    default_city: clampStr(d.default_city, 120, DEFAULT_SYSTEM_SETTINGS.default_city) || DEFAULT_SYSTEM_SETTINGS.default_city,
    default_lat: clampNum(d.default_lat, -90, 90, DEFAULT_SYSTEM_SETTINGS.default_lat),
    default_lng: clampNum(d.default_lng, -180, 180, DEFAULT_SYSTEM_SETTINGS.default_lng),
    default_search_radius_km: defaultRadius,
    max_search_radius_km: maxRadius,
    default_map_zoom: Math.round(
      clampNum(d.default_map_zoom, 5, 20, DEFAULT_SYSTEM_SETTINGS.default_map_zoom)
    ),
    auto_capture_gps:
      d.auto_capture_gps !== undefined
        ? Boolean(d.auto_capture_gps)
        : DEFAULT_SYSTEM_SETTINGS.auto_capture_gps,
    enable_cep_lookup:
      d.enable_cep_lookup !== undefined
        ? Boolean(d.enable_cep_lookup)
        : DEFAULT_SYSTEM_SETTINGS.enable_cep_lookup,
    business_categories: normalizeCategories(d.business_categories),
    default_business_status:
      d.default_business_status === "pending" ? "pending" : "active",
    allow_public_business_registration:
      d.allow_public_business_registration !== undefined
        ? Boolean(d.allow_public_business_registration)
        : DEFAULT_SYSTEM_SETTINGS.allow_public_business_registration,
    require_login_for_reviews:
      d.require_login_for_reviews !== undefined
        ? Boolean(d.require_login_for_reviews)
        : DEFAULT_SYSTEM_SETTINGS.require_login_for_reviews,
    enable_b2b_relationships:
      d.enable_b2b_relationships !== undefined
        ? Boolean(d.enable_b2b_relationships)
        : DEFAULT_SYSTEM_SETTINGS.enable_b2b_relationships,
    enable_service_bookings:
      d.enable_service_bookings !== undefined
        ? Boolean(d.enable_service_bookings)
        : DEFAULT_SYSTEM_SETTINGS.enable_service_bookings,
    base_font_size: fontSize,
    primary_color: sanitizeHexColor(d.primary_color, DEFAULT_SYSTEM_SETTINGS.primary_color),
    accent_color: sanitizeHexColor(d.accent_color, DEFAULT_SYSTEM_SETTINGS.accent_color),
    updated_by: clampStr(d.updated_by, 128, "system") || "system",
  };
}

// Starter Seed Data (persisted into Firestore when database is empty on admin login)
const SEED_BUSINESSES: Omit<Business, "owner_id">[] = [
  {
    id: "biz_1",
    name: "Café Aromas da Vila",
    category: "Alimentação & Café",
    description:
      "Cafeteria artesanal com grãos selecionados do cerrado mineiro, pães de fermentação natural e ambiente acolhedor com Wi-Fi de alta velocidade.",
    address: "Rua Fradique Coutinho, 1420",
    cep: "05416-001",
    neighborhood: "Vila Madalena",
    city: "São Paulo - SP",
    rating: 4.9,
    reviews_count: 142,
    price_level: "$$",
    is_verified: true,
    is_open: true,
    hours: "Terça a Domingo: 08:00 - 19:30",
    phone: "(11) 3042-8910",
    whatsapp: "(11) 98765-4321",
    website: "https://cafearomasdavila.com.br",
    image_url: "/src/assets/images/business_artisan_bakery_1791476536575.jpg",
    coordinates: { lat: -23.5583, lng: -46.6892 },
    status: "active",
    tags: ["Café Especial", "Brunch", "Pet Friendly", "Pães Artesanais", "Wi-Fi"],
  },
  {
    id: "biz_2",
    name: "TechHub Coworking & Inovação",
    category: "Tecnologia & Escritórios",
    description:
      "Espaço compartilhado premium com salas de reunião privativas, cabines acústicas, eventos de networking e café liberado para membros.",
    address: "Av. Brigadeiro Faria Lima, 2232",
    cep: "01451-000",
    neighborhood: "Pinheiros",
    city: "São Paulo - SP",
    rating: 4.8,
    reviews_count: 89,
    price_level: "$$$",
    is_verified: true,
    is_open: true,
    hours: "Segunda a Sábado: 24 Horas",
    phone: "(11) 4003-9120",
    whatsapp: "(11) 97123-9988",
    website: "https://techhubsp.io",
    image_url: "/src/assets/images/business_tech_coworking_1791476545066.jpg",
    coordinates: { lat: -23.5711, lng: -46.6914 },
    status: "active",
    tags: ["Coworking", "Salas de Reunião", "Startups", "Networking", "Fibra Óptica"],
  },
  {
    id: "biz_3",
    name: "Boutique Floral Jardim Secreto",
    category: "Flores & Decoração",
    description:
      "Arranjos florais contemporâneos, plantas ornamentais raras, assinatura floral semanal para residências e ambientação para pequenos eventos.",
    address: "Al. Lorena, 1560",
    cep: "01424-002",
    neighborhood: "Jardins",
    city: "São Paulo - SP",
    rating: 4.9,
    reviews_count: 67,
    price_level: "$$",
    is_verified: true,
    is_open: true,
    hours: "Segunda a Sábado: 09:00 - 18:30",
    phone: "(11) 3881-2240",
    whatsapp: "(11) 99112-3344",
    website: "https://jardimsecretoboutique.com.br",
    image_url: "/src/assets/images/business_boutique_flower_1791476554812.jpg",
    coordinates: { lat: -23.5654, lng: -46.6678 },
    status: "active",
    tags: ["Flores Naturais", "Design Botânico", "Entrega Rápida", "Presentes"],
  },
  {
    id: "biz_4",
    name: "Oficina Mecânica Precision Auto",
    category: "Serviços Automotivos",
    description:
      "Centro automotivo especializado em diagnóstico eletrônico, injeção, suspensão e alinhamento a laser com garantia de serviço e transparência total.",
    address: "Rua Teodoro Sampaio, 2100",
    cep: "05406-150",
    neighborhood: "Pinheiros",
    city: "São Paulo - SP",
    rating: 4.7,
    reviews_count: 115,
    price_level: "$$",
    is_verified: true,
    is_open: true,
    hours: "Segunda a Sexta: 08:00 - 18:00",
    phone: "(11) 3088-7711",
    whatsapp: "(11) 98111-2233",
    website: "https://precisionautosp.com.br",
    image_url: "",
    coordinates: { lat: -23.5623, lng: -46.6852 },
    status: "active",
    tags: ["Revisão Preventiva", "Freios", "Injeção Eletrônica", "Guincho"],
  },
  {
    id: "biz_5",
    name: "Clínica & Spa Veterinário Bem Estar Pet",
    category: "Saúde & Pets",
    description:
      "Cuidados veterinários completos com consultas preventivas, vacinação importada, banho & tosa terapêuticos e táxi dog com monitoramento.",
    address: "Rua Mourato Coelho, 890",
    cep: "05417-001",
    neighborhood: "Vila Madalena",
    city: "São Paulo - SP",
    rating: 4.8,
    reviews_count: 98,
    price_level: "$$",
    is_verified: true,
    is_open: true,
    hours: "Segunda a Sábado: 08:30 - 20:00",
    phone: "(11) 3219-5500",
    whatsapp: "(11) 97654-1234",
    website: "https://bemestarpet.com.br",
    image_url: "",
    coordinates: { lat: -23.5574, lng: -46.6925 },
    status: "active",
    tags: ["Veterinário", "Banho e Tosa", "Vacinas", "Emergência 24h"],
  },
  {
    id: "biz_6",
    name: "Studio Pilates & Movimento Vital",
    category: "Saúde & Bem-estar",
    description:
      "Aulas personalizadas com instrutores pós-graduados, equipamentos clássicos e foco em reabilitação postural e fortalecimento corporal.",
    address: "Rua Oscar Freire, 910",
    cep: "01426-001",
    neighborhood: "Cerqueira César",
    city: "São Paulo - SP",
    rating: 4.9,
    reviews_count: 53,
    price_level: "$$$",
    is_verified: false,
    is_open: true,
    hours: "Segunda a Sexta: 07:00 - 21:00",
    phone: "(11) 3083-9912",
    whatsapp: "(11) 99444-5566",
    website: "https://movimentovitalpilates.com.br",
    image_url: "",
    coordinates: { lat: -23.5638, lng: -46.6698 },
    status: "active",
    tags: ["Pilates Clássico", "Fisioterapia", "Postura", "Aulas Individuais"],
  },
];

const SEED_PRODUCTS: Omit<Product, "owner_id">[] = [
  {
    id: "prod_1",
    business_id: "biz_1",
    business_name: "Café Aromas da Vila",
    name: "Café Especial Catuaí Vermelho 250g",
    description:
      "Torra média, notas sensoriais de chocolate amargo e caramelo, colheita seletiva.",
    price: 42.0,
    category: "Cafés em Grão",
    in_stock: true,
  },
  {
    id: "prod_2",
    business_id: "biz_1",
    business_name: "Café Aromas da Vila",
    name: "Pão Sourdough Rústico Tradicional",
    description:
      "Fermentação lenta de 36 horas, casca crocante e miolo aerado com farinha francesa.",
    price: 28.5,
    category: "Panificação Artesanal",
    in_stock: true,
  },
  {
    id: "prod_3",
    business_id: "biz_1",
    business_name: "Café Aromas da Vila",
    name: "Croissant Folhado com Manteiga da Canastra",
    description:
      "Folhado leve e crocante, preparado diariamente com manteiga artesanal premium.",
    price: 16.0,
    category: "Panificação Artesanal",
    in_stock: true,
  },
  {
    id: "prod_4",
    business_id: "biz_3",
    business_name: "Boutique Floral Jardim Secreto",
    name: "Buquê Silvestre 'Luz da Tarde'",
    description:
      "Composição com eucalipto, hortênsias, cravos nobres e flores sazonais envoltas em papel kraft.",
    price: 185.0,
    category: "Arranjos Florais",
    in_stock: true,
  },
  {
    id: "prod_5",
    business_id: "biz_3",
    business_name: "Boutique Floral Jardim Secreto",
    name: "Vaso de Cerâmica Terracota c/ Fícus Lyrata",
    description:
      "Planta adulta exuberante em vaso artesanal drenado, ideal para salas de estar e escritórios.",
    price: 240.0,
    category: "Plantas Vivas",
    in_stock: true,
  },
  {
    id: "prod_6",
    business_id: "biz_2",
    business_name: "TechHub Coworking & Inovação",
    name: "Passe Diário Hot Desk (Day Pass)",
    description:
      "Acesso por 1 dia ao salão compartilhado, internet fibra 1Gbps, cabines de call e café à vontade.",
    price: 75.0,
    category: "Passes & Acesso",
    in_stock: true,
  },
];

const SEED_SERVICES: Omit<Service, "owner_id">[] = [
  {
    id: "srv_1",
    business_id: "biz_2",
    business_name: "TechHub Coworking & Inovação",
    name: "Locação de Sala de Reunião Executiva (10 pessoas)",
    description:
      "Tela 4K para videoconferência, lousa de vidro, microfone omnidirecional e serviço de recepção.",
    price: 130.0,
    duration: "1 hora",
    category: "Espaços Corporativos",
    is_available: true,
  },
  {
    id: "srv_2",
    business_id: "biz_4",
    business_name: "Oficina Mecânica Precision Auto",
    name: "Diagnóstico Computadorizado Completo",
    description:
      "Escaneamento de injeção, freios ABS, airbags e emissão de relatório digital com laudo técnico.",
    price: 180.0,
    duration: "45 min",
    category: "Diagnóstico",
    is_available: true,
  },
  {
    id: "srv_3",
    business_id: "biz_4",
    business_name: "Oficina Mecânica Precision Auto",
    name: "Alinhamento 3D e Balanceamento das 4 Rodas",
    description:
      "Ajuste milimétrico computadorizado para máxima segurança, estabilidade e durabilidade dos pneus.",
    price: 160.0,
    duration: "1 hora",
    category: "Suspensão & Rodas",
    is_available: true,
  },
  {
    id: "srv_4",
    business_id: "biz_5",
    business_name: "Clínica & Spa Veterinário Bem Estar Pet",
    name: "Banho Terapêutico & Hidratação de Argan",
    description:
      "Shampoo hipoalergênico especial, corte de unhas, limpeza de ouvidos e escovação dos dentes.",
    price: 95.0,
    duration: "1h 30min",
    category: "Estética Animal",
    is_available: true,
  },
  {
    id: "srv_5",
    business_id: "biz_6",
    business_name: "Studio Pilates & Movimento Vital",
    name: "Avaliação Biomecânica Postural Individual",
    description:
      "Mapeamento completo de assimetrias posturais e plano personalizado de condicionamento.",
    price: 150.0,
    duration: "1 hora",
    category: "Saúde & Fisioterapia",
    is_available: true,
  },
];

const SEED_REVIEWS: Omit<Review, "user_id">[] = [
  {
    id: "rev_1",
    business_id: "biz_1",
    business_name: "Café Aromas da Vila",
    user_name: "Juliana Rocha",
    rating: 5,
    comment:
      "Melhor cappuccino da região! Os pães artesanais saem quentinhos por volta das 9h e o atendimento é impecável.",
    created_at: "Há 2 dias",
    likes: 12,
    status: "published",
  },
  {
    id: "rev_2",
    business_id: "biz_1",
    business_name: "Café Aromas da Vila",
    user_name: "Fernando Meireles",
    rating: 5,
    comment:
      "Ambiente perfeito para trabalhar remotamente por algumas horas. Internet rápida e tomadas em quase todas as mesas.",
    created_at: "Há 5 dias",
    likes: 8,
    status: "published",
  },
  {
    id: "rev_3",
    business_id: "biz_2",
    business_name: "TechHub Coworking & Inovação",
    user_name: "Ana Beatriz Ramos",
    rating: 5,
    comment:
      "As cabines acústicas salvam qualquer reunião com cliente gringo. Estrutura impecável na Faria Lima.",
    created_at: "Há 1 semana",
    likes: 15,
    status: "published",
  },
  {
    id: "rev_4",
    business_id: "biz_3",
    business_name: "Boutique Floral Jardim Secreto",
    user_name: "Rodrigo Silveira",
    rating: 5,
    comment:
      "Encomendei flores para o aniversário da minha esposa e o buquê superou todas as expectativas. Muito bom gosto!",
    created_at: "Há 1 semana",
    likes: 7,
    status: "published",
  },
  {
    id: "rev_5",
    business_id: "biz_4",
    business_name: "Oficina Mecânica Precision Auto",
    user_name: "Marcelo Dantas",
    rating: 4,
    comment:
      "Diagnóstico transparente e sem empurrar peças desnecessárias. Cumpriram o prazo prometido à risca.",
    created_at: "Há 2 semanas",
    likes: 9,
    status: "published",
  },
];

const SEED_RELATIONSHIPS: Omit<BusinessRelationship, "created_by">[] = [
  {
    id: "rel_1",
    source_business_id: "biz_1",
    source_business_name: "Café Aromas da Vila",
    target_business_id: "biz_2",
    target_business_name: "TechHub Coworking & Inovação",
    relationship_type: "Fornecedor",
    description:
      "Fornecimento oficial de café em grãos e pães frescos para os eventos de networking e copa do Coworking.",
    created_at: "15/01/2026",
    status: "active",
  },
  {
    id: "rel_2",
    source_business_id: "biz_3",
    source_business_name: "Boutique Floral Jardim Secreto",
    target_business_id: "biz_1",
    target_business_name: "Café Aromas da Vila",
    relationship_type: "Parceiro Comercial",
    description:
      "Decoração botânica permanente do salão do café em troca de exposição de buquês exclusivos no balcão.",
    created_at: "03/02/2026",
    status: "active",
  },
  {
    id: "rel_3",
    source_business_id: "biz_3",
    source_business_name: "Boutique Floral Jardim Secreto",
    target_business_id: "biz_2",
    target_business_name: "TechHub Coworking & Inovação",
    relationship_type: "Prestador de Serviço",
    description:
      "Manutenção paisagística semanal das plantas ornamentais e jardins verticais do prédio.",
    created_at: "20/02/2026",
    status: "active",
  },
];

// Auth State Management
let currentUser: User | null = null;
let authReady = false;
const authListeners = new Set<(user: User | null, ready: boolean) => void>();
let resolveAuthInit: (() => void) | null = null;
const authInitializedPromise = new Promise<void>((resolve) => {
  resolveAuthInit = resolve;
});

function notifyAuthListeners() {
  authListeners.forEach((cb) => cb(currentUser, authReady));
}

export function subscribeAuth(
  callback: (user: User | null, ready: boolean) => void
): () => void {
  authListeners.add(callback);
  callback(currentUser, authReady);
  return () => {
    authListeners.delete(callback);
  };
}

export function waitForAuthInit(): Promise<void> {
  return authInitializedPromise;
}

// Global modal trigger listener
let loginModalListener: (() => void) | null = null;
export function onOpenLoginModal(callback: () => void) {
  loginModalListener = callback;
}

// System Settings State & Live Synchronization
let cachedSystemSettings: SystemSettings = { ...DEFAULT_SYSTEM_SETTINGS };
const settingsListeners = new Set<(settings: SystemSettings) => void>();
let settingsUnsubscribe: (() => void) | null = null;

export function applySystemTheme(settings: SystemSettings) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--primary", settings.primary_color);
  root.style.setProperty("--accent", settings.accent_color);
  const px =
    settings.base_font_size === "normal"
      ? "16px"
      : settings.base_font_size === "extra_large"
        ? "20px"
        : "18px";
  root.style.fontSize = px;
  document.title = settings.platform_tagline
    ? `${settings.platform_name} — ${settings.platform_tagline}`
    : settings.platform_name;
}

function updateCachedSystemSettings(next: SystemSettings) {
  cachedSystemSettings = next;
  applySystemTheme(next);
  settingsListeners.forEach((cb) => cb(cachedSystemSettings));
}

function ensureSettingsSubscription() {
  if (settingsUnsubscribe) return;
  try {
    settingsUnsubscribe = onSnapshot(
      doc(db, "settings", "system"),
      (snap) => {
        if (snap.exists()) {
          updateCachedSystemSettings(normalizeSystemSettings(snap.data()));
        } else {
          updateCachedSystemSettings({ ...DEFAULT_SYSTEM_SETTINGS });
        }
      },
      () => {
        // Keep defaults gracefully if listener encounters transient error
      }
    );
  } catch {
    // Ignore initialization errors outside browser
  }
}

export function getCachedSystemSettings(): SystemSettings {
  return cachedSystemSettings;
}

export function subscribeSystemSettings(
  callback: (settings: SystemSettings) => void
): () => void {
  ensureSettingsSubscription();
  settingsListeners.add(callback);
  callback(cachedSystemSettings);
  return () => {
    settingsListeners.delete(callback);
  };
}

async function seedDatabaseIfEmpty(adminUid: string): Promise<boolean> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, "businesses"), where("status", "==", "active"), limit(1))
    );
    if (!existingSnap.empty) {
      return false;
    }

    const firstSeedSnap = await getDoc(doc(db, "businesses", SEED_BUSINESSES[0].id));
    if (firstSeedSnap.exists()) {
      return false;
    }

    // Commit businesses first so exists(/businesses/{id}) checks pass for dependent collections
    const bizBatch = writeBatch(db);
    const bizTs = serverTimestamp();

    for (const biz of SEED_BUSINESSES) {
      bizBatch.set(doc(db, "businesses", biz.id), {
        ...biz,
        owner_id: adminUid,
        createdAt: bizTs,
      });
    }

    await bizBatch.commit();

    const relatedBatch = writeBatch(db);
    const relTs = serverTimestamp();

    for (const prod of SEED_PRODUCTS) {
      relatedBatch.set(doc(db, "products", prod.id), {
        ...prod,
        owner_id: adminUid,
        createdAt: relTs,
      });
    }

    for (const srv of SEED_SERVICES) {
      relatedBatch.set(doc(db, "services", srv.id), {
        ...srv,
        owner_id: adminUid,
        createdAt: relTs,
      });
    }

    for (const rev of SEED_REVIEWS) {
      relatedBatch.set(doc(db, "reviews", rev.id), {
        ...rev,
        user_id: adminUid,
        createdAt: relTs,
      });
    }

    for (const rel of SEED_RELATIONSHIPS) {
      relatedBatch.set(doc(db, "relationships", rel.id), {
        ...rel,
        created_by: adminUid,
        createdAt: relTs,
      });
    }

    await relatedBatch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, "businesses/seed");
  }
}

async function syncUserProfile(fbUser: FirebaseUser): Promise<User> {
  const userRef = doc(db, "users", fbUser.uid);
  const isBootstrap = isBootstrappedAdminAuth(fbUser);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${fbUser.uid}`);
  }

  let profile: User;

  if (!userSnap.exists()) {
    const fullName = clampStr(
      fbUser.displayName || fbUser.email?.split("@")[0] || "Usuário Google",
      120,
      "Usuário"
    );
    const email = clampStr(fbUser.email, 200);
    const photoUrl = clampStr(fbUser.photoURL, 500);

    const newUserDoc = {
      id: fbUser.uid,
      full_name: fullName,
      email,
      role: isBootstrap ? ("admin" as const) : ("user" as const),
      ...(photoUrl ? { profile_photo_url: photoUrl } : {}),
      can_manage_relationships: isBootstrap,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, newUserDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${fbUser.uid}`);
    }

    profile = {
      id: fbUser.uid,
      full_name: fullName,
      email,
      role: newUserDoc.role,
      profile_photo_url: photoUrl || undefined,
      can_manage_relationships: isBootstrap,
    };
  } else {
    const data = userSnap.data();
    profile = {
      id: data.id || fbUser.uid,
      full_name: data.full_name || fbUser.displayName || "Usuário",
      email: data.email || fbUser.email || "",
      role: data.role || "user",
      profile_photo_url: data.profile_photo_url,
      can_manage_relationships: Boolean(data.can_manage_relationships),
    };

    // Ensure bootstrapped admin always retains admin role & relationships permission
    if (isBootstrap && (profile.role !== "admin" || !profile.can_manage_relationships)) {
      try {
        await updateDoc(userRef, {
          role: "admin",
          can_manage_relationships: true,
        });
        profile.role = "admin";
        profile.can_manage_relationships = true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${fbUser.uid}`);
      }
    }
  }

  // Ensure /admins/{uid} doc exists for bootstrapped admin
  if (isBootstrap) {
    const adminRef = doc(db, "admins", fbUser.uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: fbUser.uid,
          email: clampStr(fbUser.email, 200),
          grantedBy: "bootstrap",
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${fbUser.uid}`);
    }

    // Automatically populate starter data on first admin login if empty
    await seedDatabaseIfEmpty(fbUser.uid);
  }

  return profile;
}

onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) {
    currentUser = null;
    authReady = true;
    notifyAuthListeners();
    if (resolveAuthInit) {
      resolveAuthInit();
      resolveAuthInit = null;
    }
    return;
  }

  try {
    currentUser = await syncUserProfile(fbUser);
  } catch (error) {
    console.error("Failed to sync user profile:", error);
    currentUser = {
      id: fbUser.uid,
      full_name: fbUser.displayName || fbUser.email || "Usuário",
      email: fbUser.email || "",
      role: isBootstrappedAdminAuth(fbUser) ? "admin" : "user",
      profile_photo_url: fbUser.photoURL || undefined,
      can_manage_relationships: isBootstrappedAdminAuth(fbUser),
    };
  } finally {
    authReady = true;
    notifyAuthListeners();
    if (resolveAuthInit) {
      resolveAuthInit();
      resolveAuthInit = null;
    }
  }
});

function docToBusiness(id: string, d: Record<string, any>): Business {
  return {
    id,
    name: d.name || "",
    category: d.category || "",
    description: d.description || "",
    address: d.address || "",
    cep: d.cep,
    neighborhood: d.neighborhood || "",
    city: d.city || "",
    rating: typeof d.rating === "number" ? d.rating : 5,
    reviews_count: typeof d.reviews_count === "number" ? d.reviews_count : 0,
    price_level: d.price_level || "$$",
    is_verified: Boolean(d.is_verified),
    is_open: d.is_open !== undefined ? Boolean(d.is_open) : true,
    hours: d.hours || "",
    phone: d.phone || "",
    whatsapp: d.whatsapp || "",
    website: d.website || "",
    image_url: d.image_url || "",
    coordinates: d.coordinates || { lat: -23.5615, lng: -46.682 },
    owner_id: d.owner_id || "",
    status: d.status || "active",
    tags: Array.isArray(d.tags) ? d.tags : [],
  };
}

export const firebaseClient = {
  auth: {
    me: async (): Promise<User | null> => {
      await waitForAuthInit();
      return currentUser;
    },
    loginWithGoogle: async (): Promise<User> => {
      const cred = await signInWithPopup(auth, googleProvider);
      currentUser = await syncUserProfile(cred.user);
      notifyAuthListeners();
      return currentUser;
    },
    logout: async (): Promise<void> => {
      await signOut(auth);
      currentUser = null;
      notifyAuthListeners();
    },
    redirectToLogin: () => {
      if (loginModalListener) {
        loginModalListener();
      }
    },
  },

  admin: {
    seedSampleData: async (): Promise<boolean> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Faça login como administrador para carregar os dados.");
      }
      return seedDatabaseIfEmpty(auth.currentUser.uid);
    },
  },

  users: {
    list: async (): Promise<User[]> => {
      await waitForAuthInit();
      if (!auth.currentUser) return [];

      try {
        const snap = isBootstrappedAdminAuth()
          ? await getDocs(collection(db, "users"))
          : await getDocs(
              query(collection(db, "users"), where("id", "==", auth.currentUser.uid))
            );
        return snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            full_name: data.full_name || "",
            email: data.email || "",
            role: data.role || "user",
            profile_photo_url: data.profile_photo_url,
            can_manage_relationships: Boolean(data.can_manage_relationships),
          };
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, "users");
      }
    },
    update: async (id: string, updates: Partial<User>): Promise<User> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      const userRef = doc(db, "users", targetId);

      const cleanUpdates: Record<string, any> = {};
      if (updates.full_name !== undefined) {
        cleanUpdates.full_name = clampStr(updates.full_name, 120, "Usuário");
      }
      if (updates.profile_photo_url !== undefined) {
        cleanUpdates.profile_photo_url = clampStr(updates.profile_photo_url, 500);
      }
      if (updates.role !== undefined) {
        cleanUpdates.role = updates.role;
      }
      if (updates.can_manage_relationships !== undefined) {
        cleanUpdates.can_manage_relationships = Boolean(updates.can_manage_relationships);
      }

      try {
        await updateDoc(userRef, cleanUpdates);

        // Keep /admins/{uid} registry in sync when an admin changes a user's role
        if (updates.role !== undefined && auth.currentUser) {
          const adminRef = doc(db, "admins", targetId);
          if (updates.role === "admin") {
            const snap = await getDoc(userRef);
            const targetEmail = snap.exists() ? snap.data().email || "" : "";
            await setDoc(adminRef, {
              uid: targetId,
              email: clampStr(targetEmail, 200, "admin@businessaroundme.com"),
              grantedBy: auth.currentUser.uid,
              createdAt: serverTimestamp(),
            });
          } else if (updates.email !== BOOTSTRAP_ADMIN_EMAIL) {
            const adminSnap = await getDoc(adminRef);
            if (adminSnap.exists()) {
              await deleteDoc(adminRef);
            }
          }
        }

        const refreshed = await getDoc(userRef);
        const data = refreshed.data()!;
        const updatedUser: User = {
          id: refreshed.id,
          full_name: data.full_name,
          email: data.email,
          role: data.role,
          profile_photo_url: data.profile_photo_url,
          can_manage_relationships: Boolean(data.can_manage_relationships),
        };
        if (currentUser?.id === targetId) {
          currentUser = updatedUser;
          notifyAuthListeners();
        }
        return updatedUser;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${targetId}`);
      }
    },
    create: async (data: Omit<User, "id">): Promise<User> => {
      await waitForAuthInit();
      const id = generateId("usr");
      const payload = {
        id,
        full_name: clampStr(data.full_name, 120, "Usuário"),
        email: clampStr(data.email, 200),
        role: data.role || "user",
        ...(data.profile_photo_url
          ? { profile_photo_url: clampStr(data.profile_photo_url, 500) }
          : {}),
        can_manage_relationships: Boolean(data.can_manage_relationships),
        createdAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, "users", id), payload);
        return {
          id,
          full_name: payload.full_name,
          email: payload.email,
          role: payload.role,
          profile_photo_url: payload.profile_photo_url,
          can_manage_relationships: payload.can_manage_relationships,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${id}`);
      }
    },
  },

  businesses: {
    list: async (filters?: {
      category?: string;
      query?: string;
      verifiedOnly?: boolean;
    }): Promise<Business[]> => {
      await waitForAuthInit();
      try {
        const snap = isBootstrappedAdminAuth()
          ? await getDocs(collection(db, "businesses"))
          : await getDocs(
              query(collection(db, "businesses"), where("status", "==", "active"))
            );

        const map = new Map<string, Business>();
        snap.docs.forEach((d) => {
          map.set(d.id, docToBusiness(d.id, d.data()));
        });

        // Also include businesses owned by current non-admin user (e.g., pending)
        if (auth.currentUser && !isBootstrappedAdminAuth()) {
          const ownSnap = await getDocs(
            query(
              collection(db, "businesses"),
              where("owner_id", "==", auth.currentUser.uid)
            )
          );
          ownSnap.docs.forEach((d) => {
            map.set(d.id, docToBusiness(d.id, d.data()));
          });
        }

        let list = Array.from(map.values());

        if (filters?.query) {
          const q = filters.query.toLowerCase();
          list = list.filter(
            (b) =>
              b.name.toLowerCase().includes(q) ||
              b.description.toLowerCase().includes(q) ||
              b.neighborhood.toLowerCase().includes(q) ||
              b.category.toLowerCase().includes(q) ||
              b.tags.some((t) => t.toLowerCase().includes(q))
          );
        }
        if (filters?.category && filters.category !== "all") {
          list = list.filter((b) =>
            b.category.toLowerCase().includes(filters.category!.toLowerCase())
          );
        }
        if (filters?.verifiedOnly) {
          list = list.filter((b) => b.is_verified);
        }

        return list;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, "businesses");
      }
    },
    get: async (id: string): Promise<Business | null> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      try {
        const snap = await getDoc(doc(db, "businesses", targetId));
        if (!snap.exists()) return null;
        return docToBusiness(snap.id, snap.data());
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `businesses/${targetId}`);
      }
    },
    create: async (
      data: Omit<Business, "id" | "rating" | "reviews_count">
    ): Promise<Business> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação necessária para cadastrar um negócio.");
      }

      const id = generateId("biz");
      const isAdminUser = currentUser?.role === "admin" || isBootstrappedAdminAuth();
      const ownerId = isAdminUser
        ? sanitizeId(data.owner_id || auth.currentUser.uid)
        : auth.currentUser.uid;

      const payload: Record<string, any> = {
        id,
        name: clampStr(data.name, 150, "Novo Negócio"),
        category: clampStr(data.category, 80, "Geral"),
        description: clampStr(data.description, 2000),
        address: clampStr(data.address, 250),
        neighborhood: clampStr(data.neighborhood, 100),
        city: clampStr(data.city, 120),
        rating: 5.0,
        reviews_count: 1,
        price_level: data.price_level || "$$",
        is_verified: isAdminUser ? Boolean(data.is_verified) : false,
        is_open: data.is_open !== undefined ? Boolean(data.is_open) : true,
        hours: clampStr(data.hours, 160),
        phone: clampStr(data.phone, 40),
        whatsapp: clampStr(data.whatsapp, 40),
        website: clampStr(data.website, 300),
        image_url: clampStr(data.image_url, 500),
        coordinates: {
          lat: Number(data.coordinates?.lat ?? cachedSystemSettings.default_lat),
          lng: Number(data.coordinates?.lng ?? cachedSystemSettings.default_lng),
        },
        owner_id: ownerId,
        status: isAdminUser
          ? data.status || cachedSystemSettings.default_business_status
          : cachedSystemSettings.default_business_status,
        tags: clampTags(data.tags),
        createdAt: serverTimestamp(),
      };

      if (data.cep && data.cep.trim()) {
        payload.cep = clampStr(data.cep, 10);
      }

      try {
        await setDoc(doc(db, "businesses", id), payload);
        return docToBusiness(id, payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `businesses/${id}`);
      }
    },
    update: async (id: string, updates: Partial<Business>): Promise<Business> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      const bizRef = doc(db, "businesses", targetId);

      const cleanUpdates: Record<string, any> = {};
      if (updates.name !== undefined) cleanUpdates.name = clampStr(updates.name, 150);
      if (updates.category !== undefined) cleanUpdates.category = clampStr(updates.category, 80);
      if (updates.description !== undefined)
        cleanUpdates.description = clampStr(updates.description, 2000);
      if (updates.address !== undefined) cleanUpdates.address = clampStr(updates.address, 250);
      if (updates.cep !== undefined && updates.cep.trim())
        cleanUpdates.cep = clampStr(updates.cep, 10);
      if (updates.neighborhood !== undefined)
        cleanUpdates.neighborhood = clampStr(updates.neighborhood, 100);
      if (updates.city !== undefined) cleanUpdates.city = clampStr(updates.city, 120);
      if (updates.price_level !== undefined) cleanUpdates.price_level = updates.price_level;
      if (updates.is_open !== undefined) cleanUpdates.is_open = Boolean(updates.is_open);
      if (updates.hours !== undefined) cleanUpdates.hours = clampStr(updates.hours, 160);
      if (updates.phone !== undefined) cleanUpdates.phone = clampStr(updates.phone, 40);
      if (updates.whatsapp !== undefined) cleanUpdates.whatsapp = clampStr(updates.whatsapp, 40);
      if (updates.website !== undefined) cleanUpdates.website = clampStr(updates.website, 300);
      if (updates.image_url !== undefined) cleanUpdates.image_url = clampStr(updates.image_url, 500);
      if (updates.coordinates !== undefined) {
        cleanUpdates.coordinates = {
          lat: Number(updates.coordinates.lat),
          lng: Number(updates.coordinates.lng),
        };
      }
      if (updates.tags !== undefined) cleanUpdates.tags = clampTags(updates.tags);
      if (updates.is_verified !== undefined) {
        const isAdminUser = currentUser?.role === "admin" || isBootstrappedAdminAuth();
        if (isAdminUser) {
          cleanUpdates.is_verified = Boolean(updates.is_verified);
        }
      }
      if (updates.status !== undefined) {
        const isAdminUser = currentUser?.role === "admin" || isBootstrappedAdminAuth();
        if (isAdminUser) {
          cleanUpdates.status = updates.status;
        }
      }

      try {
        await updateDoc(bizRef, cleanUpdates);
        const snap = await getDoc(bizRef);
        return docToBusiness(snap.id, snap.data()!);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `businesses/${targetId}`);
      }
    },
    delete: async (id: string): Promise<void> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      try {
        await deleteDoc(doc(db, "businesses", targetId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `businesses/${targetId}`);
      }
    },
  },

  products: {
    list: async (businessId?: string): Promise<Product[]> => {
      await waitForAuthInit();
      try {
        const snap = isBootstrappedAdminAuth()
          ? await getDocs(collection(db, "products"))
          : await getDocs(query(collection(db, "products"), where("in_stock", "==", true)));

        let list: Product[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            business_id: data.business_id,
            business_name: data.business_name,
            owner_id: data.owner_id,
            name: data.name,
            description: data.description,
            price: Number(data.price || 0),
            category: data.category,
            image_url: data.image_url,
            in_stock: Boolean(data.in_stock),
          };
        });

        if (businessId) {
          list = list.filter((p) => p.business_id === businessId);
        }
        return list;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, "products");
      }
    },
    create: async (data: Omit<Product, "id">): Promise<Product> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação necessária para adicionar produto.");
      }
      const id = generateId("prod");
      const ownerId = auth.currentUser.uid;
      const payload: Record<string, any> = {
        id,
        business_id: sanitizeId(data.business_id),
        business_name: clampStr(data.business_name, 150),
        owner_id: ownerId,
        name: clampStr(data.name, 150, "Produto"),
        description: clampStr(data.description, 1000),
        price: Math.max(0, Number(data.price || 0)),
        category: clampStr(data.category, 80, "Geral"),
        in_stock: data.in_stock !== undefined ? Boolean(data.in_stock) : true,
        createdAt: serverTimestamp(),
      };
      if (data.image_url && data.image_url.trim()) {
        payload.image_url = clampStr(data.image_url, 500);
      }

      try {
        await setDoc(doc(db, "products", id), payload);
        return {
          id,
          business_id: payload.business_id,
          business_name: payload.business_name,
          owner_id: ownerId,
          name: payload.name,
          description: payload.description,
          price: payload.price,
          category: payload.category,
          image_url: payload.image_url,
          in_stock: payload.in_stock,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
      }
    },
    update: async (id: string, updates: Partial<Product>): Promise<Product> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      const ref = doc(db, "products", targetId);
      const cleanUpdates: Record<string, any> = {};
      if (updates.name !== undefined) cleanUpdates.name = clampStr(updates.name, 150);
      if (updates.description !== undefined)
        cleanUpdates.description = clampStr(updates.description, 1000);
      if (updates.price !== undefined) cleanUpdates.price = Math.max(0, Number(updates.price));
      if (updates.category !== undefined) cleanUpdates.category = clampStr(updates.category, 80);
      if (updates.in_stock !== undefined) cleanUpdates.in_stock = Boolean(updates.in_stock);
      if (updates.business_name !== undefined)
        cleanUpdates.business_name = clampStr(updates.business_name, 150);

      try {
        await updateDoc(ref, cleanUpdates);
        const snap = await getDoc(ref);
        const d = snap.data()!;
        return {
          id: snap.id,
          business_id: d.business_id,
          business_name: d.business_name,
          owner_id: d.owner_id,
          name: d.name,
          description: d.description,
          price: Number(d.price),
          category: d.category,
          image_url: d.image_url,
          in_stock: Boolean(d.in_stock),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `products/${targetId}`);
      }
    },
    delete: async (id: string): Promise<void> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      try {
        await deleteDoc(doc(db, "products", targetId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `products/${targetId}`);
      }
    },
  },

  services: {
    list: async (businessId?: string): Promise<Service[]> => {
      await waitForAuthInit();
      try {
        const snap = isBootstrappedAdminAuth()
          ? await getDocs(collection(db, "services"))
          : await getDocs(
              query(collection(db, "services"), where("is_available", "==", true))
            );

        let list: Service[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            business_id: data.business_id,
            business_name: data.business_name,
            owner_id: data.owner_id,
            name: data.name,
            description: data.description,
            price: Number(data.price || 0),
            duration: data.duration || "1 hora",
            category: data.category,
            is_available: Boolean(data.is_available),
          };
        });

        if (businessId) {
          list = list.filter((s) => s.business_id === businessId);
        }
        return list;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, "services");
      }
    },
    create: async (data: Omit<Service, "id">): Promise<Service> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação necessária para cadastrar serviço.");
      }
      const id = generateId("srv");
      const ownerId = auth.currentUser.uid;
      const payload = {
        id,
        business_id: sanitizeId(data.business_id),
        business_name: clampStr(data.business_name, 150),
        owner_id: ownerId,
        name: clampStr(data.name, 150, "Serviço"),
        description: clampStr(data.description, 1000),
        price: Math.max(0, Number(data.price || 0)),
        duration: clampStr(data.duration, 60, "1 hora"),
        category: clampStr(data.category, 80, "Serviços"),
        is_available: data.is_available !== undefined ? Boolean(data.is_available) : true,
        createdAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, "services", id), payload);
        return {
          id,
          business_id: payload.business_id,
          business_name: payload.business_name,
          owner_id: ownerId,
          name: payload.name,
          description: payload.description,
          price: payload.price,
          duration: payload.duration,
          category: payload.category,
          is_available: payload.is_available,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `services/${id}`);
      }
    },
    update: async (id: string, updates: Partial<Service>): Promise<Service> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      const ref = doc(db, "services", targetId);
      const cleanUpdates: Record<string, any> = {};
      if (updates.name !== undefined) cleanUpdates.name = clampStr(updates.name, 150);
      if (updates.description !== undefined)
        cleanUpdates.description = clampStr(updates.description, 1000);
      if (updates.price !== undefined) cleanUpdates.price = Math.max(0, Number(updates.price));
      if (updates.duration !== undefined) cleanUpdates.duration = clampStr(updates.duration, 60);
      if (updates.category !== undefined) cleanUpdates.category = clampStr(updates.category, 80);
      if (updates.is_available !== undefined)
        cleanUpdates.is_available = Boolean(updates.is_available);

      try {
        await updateDoc(ref, cleanUpdates);
        const snap = await getDoc(ref);
        const d = snap.data()!;
        return {
          id: snap.id,
          business_id: d.business_id,
          business_name: d.business_name,
          owner_id: d.owner_id,
          name: d.name,
          description: d.description,
          price: Number(d.price),
          duration: d.duration,
          category: d.category,
          is_available: Boolean(d.is_available),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `services/${targetId}`);
      }
    },
    delete: async (id: string): Promise<void> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      try {
        await deleteDoc(doc(db, "services", targetId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `services/${targetId}`);
      }
    },
  },

  reviews: {
    list: async (businessId?: string): Promise<Review[]> => {
      await waitForAuthInit();
      try {
        const snap = isBootstrappedAdminAuth()
          ? await getDocs(collection(db, "reviews"))
          : await getDocs(
              query(collection(db, "reviews"), where("status", "==", "published"))
            );

        let list: Review[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            business_id: data.business_id,
            business_name: data.business_name,
            user_id: data.user_id,
            user_name: data.user_name,
            user_avatar: data.user_avatar,
            rating: Number(data.rating || 5),
            comment: data.comment,
            created_at: data.created_at || "Recente",
            likes: Number(data.likes || 0),
            status: data.status || "published",
          };
        });

        if (businessId) {
          list = list.filter((r) => r.business_id === businessId);
        }
        return list;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, "reviews");
      }
    },
    create: async (
      data: Omit<Review, "id" | "created_at" | "likes">
    ): Promise<Review> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação necessária para publicar avaliação.");
      }

      const id = generateId("rev");
      const userId = auth.currentUser.uid;
      const clampedRating = Math.min(5, Math.max(1, Math.round(Number(data.rating || 5))));
      const bizId = sanitizeId(data.business_id);

      const payload: Record<string, any> = {
        id,
        business_id: bizId,
        business_name: clampStr(data.business_name, 150),
        user_id: userId,
        user_name: clampStr(data.user_name || currentUser?.full_name, 120, "Cliente"),
        rating: clampedRating,
        comment: clampStr(data.comment, 1500),
        created_at: "Agora mesmo",
        likes: 0,
        status: "published",
        createdAt: serverTimestamp(),
      };

      if (data.user_avatar || currentUser?.profile_photo_url) {
        payload.user_avatar = clampStr(
          data.user_avatar || currentUser?.profile_photo_url,
          500
        );
      }

      try {
        // Compute updated business rating
        const bizRef = doc(db, "businesses", bizId);
        const bizSnap = await getDoc(bizRef);
        const existingReviewsSnap = await getDocs(
          query(collection(db, "reviews"), where("status", "==", "published"))
        );
        const bizReviews = existingReviewsSnap.docs
          .map((d) => d.data())
          .filter((r) => r.business_id === bizId);

        const batch = writeBatch(db);
        batch.set(doc(db, "reviews", id), payload);

        if (bizSnap.exists()) {
          const currentCount = Number(bizSnap.data().reviews_count || 0);
          const totalRatings =
            bizReviews.reduce((sum, r) => sum + Number(r.rating || 5), 0) +
            clampedRating;
          const countForAvg = bizReviews.length + 1;
          const avg = parseFloat((totalRatings / countForAvg).toFixed(1));
          batch.update(bizRef, {
            rating: Math.min(5, Math.max(0, avg)),
            reviews_count: currentCount + 1,
          });
        }

        await batch.commit();

        return {
          id,
          business_id: payload.business_id,
          business_name: payload.business_name,
          user_id: userId,
          user_name: payload.user_name,
          user_avatar: payload.user_avatar,
          rating: clampedRating,
          comment: payload.comment,
          created_at: payload.created_at,
          likes: 0,
          status: "published",
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `reviews/${id}`);
      }
    },
    getUserLikedMap: async (reviewIds: string[]): Promise<Record<string, boolean>> => {
      await waitForAuthInit();
      if (!auth.currentUser || reviewIds.length === 0) return {};
      const uid = auth.currentUser.uid;
      const map: Record<string, boolean> = {};

      await Promise.all(
        reviewIds.map(async (revId) => {
          const cleanRevId = sanitizeId(revId);
          try {
            const snap = await getDoc(doc(db, "reviews", cleanRevId, "likes", uid));
            map[revId] = snap.exists();
          } catch {
            map[revId] = false;
          }
        })
      );

      return map;
    },
    toggleLike: async (
      reviewId: string
    ): Promise<{ liked: boolean; likesDelta: number }> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação necessária para curtir avaliação.");
      }

      const cleanRevId = sanitizeId(reviewId);
      const uid = auth.currentUser.uid;
      const likeRef = doc(db, "reviews", cleanRevId, "likes", uid);
      const revRef = doc(db, "reviews", cleanRevId);

      try {
        const likeSnap = await getDoc(likeRef);
        const batch = writeBatch(db);

        if (likeSnap.exists()) {
          batch.delete(likeRef);
          batch.update(revRef, { likes: increment(-1) });
          await batch.commit();
          return { liked: false, likesDelta: -1 };
        } else {
          batch.set(likeRef, {
            user_id: uid,
            createdAt: serverTimestamp(),
          });
          batch.update(revRef, { likes: increment(1) });
          await batch.commit();
          return { liked: true, likesDelta: 1 };
        }
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.WRITE,
          `reviews/${cleanRevId}/likes/${uid}`
        );
      }
    },
    delete: async (id: string): Promise<void> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      try {
        await deleteDoc(doc(db, "reviews", targetId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `reviews/${targetId}`);
      }
    },
  },

  relationships: {
    list: async (): Promise<BusinessRelationship[]> => {
      await waitForAuthInit();
      try {
        const snap = isBootstrappedAdminAuth()
          ? await getDocs(collection(db, "relationships"))
          : await getDocs(
              query(collection(db, "relationships"), where("status", "==", "active"))
            );
        return snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            source_business_id: data.source_business_id,
            source_business_name: data.source_business_name,
            target_business_id: data.target_business_id,
            target_business_name: data.target_business_name,
            relationship_type: data.relationship_type,
            description: data.description,
            created_by: data.created_by,
            created_at: data.created_at,
            status: data.status || "active",
          };
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, "relationships");
      }
    },
    create: async (
      data: Omit<BusinessRelationship, "id" | "created_at">
    ): Promise<BusinessRelationship> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação necessária para criar relacionamento.");
      }

      const id = generateId("rel");
      const today = new Date();
      const dateStr = `${String(today.getDate()).padStart(2, "0")}/${String(
        today.getMonth() + 1
      ).padStart(2, "0")}/${today.getFullYear()}`;

      const payload = {
        id,
        source_business_id: sanitizeId(data.source_business_id),
        source_business_name: clampStr(data.source_business_name, 150),
        target_business_id: sanitizeId(data.target_business_id),
        target_business_name: clampStr(data.target_business_name, 150),
        relationship_type: data.relationship_type,
        description: clampStr(data.description, 1000),
        created_by: auth.currentUser.uid,
        created_at: dateStr,
        status: "active" as const,
        createdAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, "relationships", id), payload);
        return {
          id,
          source_business_id: payload.source_business_id,
          source_business_name: payload.source_business_name,
          target_business_id: payload.target_business_id,
          target_business_name: payload.target_business_name,
          relationship_type: payload.relationship_type,
          description: payload.description,
          created_by: payload.created_by,
          created_at: payload.created_at,
          status: payload.status,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `relationships/${id}`);
      }
    },
    delete: async (id: string): Promise<void> => {
      await waitForAuthInit();
      const targetId = sanitizeId(id);
      try {
        await deleteDoc(doc(db, "relationships", targetId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `relationships/${targetId}`);
      }
    },
  },

  bookings: {
    list: async (): Promise<Booking[]> => {
      await waitForAuthInit();
      if (!auth.currentUser) return [];
      const uid = auth.currentUser.uid;

      try {
        const map = new Map<string, Booking>();
        if (isBootstrappedAdminAuth()) {
          const snap = await getDocs(collection(db, "bookings"));
          snap.docs.forEach((d) => {
            const data = d.data();
            map.set(d.id, {
              id: d.id,
              service_id: data.service_id,
              service_name: data.service_name,
              business_id: data.business_id,
              business_name: data.business_name,
              business_owner_id: data.business_owner_id,
              user_id: data.user_id,
              client_name: data.client_name,
              client_phone: data.client_phone,
              booking_date: data.booking_date,
              status: data.status || "pending",
            });
          });
        } else {
          const [clientSnap, ownerSnap] = await Promise.all([
            getDocs(query(collection(db, "bookings"), where("user_id", "==", uid))),
            getDocs(
              query(collection(db, "bookings"), where("business_owner_id", "==", uid))
            ),
          ]);
          [...clientSnap.docs, ...ownerSnap.docs].forEach((d) => {
            const data = d.data();
            map.set(d.id, {
              id: d.id,
              service_id: data.service_id,
              service_name: data.service_name,
              business_id: data.business_id,
              business_name: data.business_name,
              business_owner_id: data.business_owner_id,
              user_id: data.user_id,
              client_name: data.client_name,
              client_phone: data.client_phone,
              booking_date: data.booking_date,
              status: data.status || "pending",
            });
          });
        }
        return Array.from(map.values());
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, "bookings");
      }
    },
    create: async (
      data: Omit<Booking, "id" | "user_id" | "status" | "business_owner_id"> & {
        business_owner_id?: string;
      }
    ): Promise<Booking> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação necessária para agendar serviço.");
      }

      const id = generateId("bkg");
      const bizId = sanitizeId(data.business_id);
      let ownerId = data.business_owner_id ? sanitizeId(data.business_owner_id) : "";

      if (!ownerId) {
        const bizSnap = await getDoc(doc(db, "businesses", bizId));
        ownerId = bizSnap.exists() ? bizSnap.data().owner_id : auth.currentUser.uid;
      }

      const payload = {
        id,
        service_id: sanitizeId(data.service_id),
        service_name: clampStr(data.service_name, 150),
        business_id: bizId,
        business_name: clampStr(data.business_name, 150),
        business_owner_id: ownerId,
        user_id: auth.currentUser.uid,
        client_name: clampStr(data.client_name, 120, "Cliente"),
        client_phone: clampStr(data.client_phone, 40),
        booking_date: clampStr(data.booking_date, 40),
        status: "pending" as const,
        createdAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, "bookings", id), payload);
        return {
          id,
          service_id: payload.service_id,
          service_name: payload.service_name,
          business_id: payload.business_id,
          business_name: payload.business_name,
          business_owner_id: payload.business_owner_id,
          user_id: payload.user_id,
          client_name: payload.client_name,
          client_phone: payload.client_phone,
          booking_date: payload.booking_date,
          status: payload.status,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `bookings/${id}`);
      }
    },
  },

  settings: {
    get: async (): Promise<SystemSettings> => {
      try {
        const snap = await getDoc(doc(db, "settings", "system"));
        if (!snap.exists()) {
          updateCachedSystemSettings({ ...DEFAULT_SYSTEM_SETTINGS });
          return cachedSystemSettings;
        }
        const normalized = normalizeSystemSettings(snap.data());
        updateCachedSystemSettings(normalized);
        return normalized;
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, "settings/system");
      }
    },
    save: async (
      updates: Partial<Omit<SystemSettings, "id" | "updated_by">>
    ): Promise<SystemSettings> => {
      await waitForAuthInit();
      if (!auth.currentUser) {
        throw new Error("Autenticação de administrador necessária para salvar parâmetros.");
      }

      const ref = doc(db, "settings", "system");
      const normalized = normalizeSystemSettings({
        ...cachedSystemSettings,
        ...updates,
        id: "system",
        updated_by: auth.currentUser.uid,
      });

      const basePayload = {
        id: "system" as const,
        platform_name: normalized.platform_name,
        platform_tagline: normalized.platform_tagline,
        support_email: normalized.support_email,
        support_whatsapp: normalized.support_whatsapp,
        maintenance_mode: normalized.maintenance_mode,
        default_city: normalized.default_city,
        default_lat: normalized.default_lat,
        default_lng: normalized.default_lng,
        default_search_radius_km: normalized.default_search_radius_km,
        max_search_radius_km: normalized.max_search_radius_km,
        default_map_zoom: normalized.default_map_zoom,
        auto_capture_gps: normalized.auto_capture_gps,
        enable_cep_lookup: normalized.enable_cep_lookup,
        business_categories: normalized.business_categories,
        default_business_status: normalized.default_business_status,
        allow_public_business_registration: normalized.allow_public_business_registration,
        require_login_for_reviews: normalized.require_login_for_reviews,
        enable_b2b_relationships: normalized.enable_b2b_relationships,
        enable_service_bookings: normalized.enable_service_bookings,
        base_font_size: normalized.base_font_size,
        primary_color: normalized.primary_color,
        accent_color: normalized.accent_color,
        updated_by: auth.currentUser.uid,
      };

      try {
        const existingSnap = await getDoc(ref);
        if (!existingSnap.exists()) {
          const ts = serverTimestamp();
          await setDoc(ref, {
            ...basePayload,
            createdAt: ts,
            updatedAt: ts,
          });
        } else {
          await updateDoc(ref, {
            ...basePayload,
            updatedAt: serverTimestamp(),
          });
        }
        updateCachedSystemSettings(normalized);
        return normalized;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, "settings/system");
      }
    },
    resetToDefaults: async (): Promise<SystemSettings> => {
      return firebaseClient.settings.save({
        ...DEFAULT_SYSTEM_SETTINGS,
      });
    },
  },
};
