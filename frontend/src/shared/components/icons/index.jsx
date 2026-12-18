// Ícones do app (Lucide) com os nomes IconX; ponto único para trocar ou adicionar ícones.
// Usado por: vários arquivos (75 no total)

/*
 * Icones do app: Lucide (https://lucide.dev) com os nomes e o traco que o app ja usava.
 * Para um icone novo, importe o do `lucide-react` aqui e exporte como `IconNome`;
 * nao desenhe SVG na mao. Tamanho e cor vem do CSS do lugar onde o icone e usado.
 */
import {
  Activity,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Archive,
  Ban,
  Bell,
  Calendar,
  Camera,
  Check,
  Copy,
  Mail,
  Send,
  ChartNoAxesColumn,
  ChevronDown,
  CircleDollarSign,
  Clock,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Info,
  Landmark,
  House,
  LayoutDashboard,
  LayoutGrid,
  Maximize2,
  Lock,
  LockOpen,
  LogOut,
  Menu,
  Monitor,
  EllipsisVertical,
  Pencil,
  Plus,
  Repeat,
  Rows3,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  TrendingUp,
  TriangleAlert,
  User,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';

const STROKE = 1.8;
const icon = (Lucide, defaults = {}) =>
  function Icon(props) {
    return <Lucide strokeWidth={STROKE} {...defaults} {...props} />;
  };

export const IconDashboard = icon(LayoutDashboard);
export const IconBank = icon(Landmark);
export const IconSwap = icon(ArrowLeftRight);
export const IconArrowDown = icon(ArrowDown);
export const IconArrowUp = icon(ArrowUp);
export const IconInstallments = icon(Rows3);
export const IconCard = icon(CreditCard);
export const IconGrid = icon(LayoutGrid);
export const IconTrendUp = icon(TrendingUp);
export const IconWallet = icon(Wallet);
export const IconCoin = icon(CircleDollarSign);
export const IconChart = icon(ChartNoAxesColumn);
export const IconGear = icon(Settings);
export const IconUser = icon(User);
export const IconLogout = icon(LogOut);
export const IconPencil = icon(Pencil);
export const IconInfo = icon(Info);
export const IconTrash = icon(Trash2);
export const IconCamera = icon(Camera);
export const IconArchive = icon(Archive);
export const IconEye = icon(Eye);
export const IconEyeOff = icon(EyeOff);
export const IconLock = icon(Lock);
export const IconSliders = icon(SlidersHorizontal);
export const IconMonitor = icon(Monitor);
export const IconPhone = icon(Smartphone);
export const IconChevronDown = icon(ChevronDown, { size: 14, strokeWidth: 2 });
export const IconSearch = icon(Search, { strokeWidth: 2 });
export const IconCheck = icon(Check);
export const IconMail = icon(Mail);
export const IconAlert = icon(TriangleAlert);
export const IconClock = icon(Clock);
export const IconRepeat = icon(Repeat);
export const IconBell = icon(Bell);
export const IconMenu = icon(Menu);
export const IconUsers = icon(Users);
export const IconClose = icon(X);
export const IconDownload = icon(Download);
export const IconExpand = icon(Maximize2, { size: 11 });
export const IconCopy = icon(Copy);
export const IconSend = icon(Send);
export const IconMore = icon(EllipsisVertical);
export const IconPlus =icon(Plus, { strokeWidth: 2 });
export const IconCalendar = icon(Calendar);
export const IconActivity = icon(Activity);
export const IconBan = icon(Ban);
export const IconHome = icon(House);
export const IconUnlock = icon(LockOpen);
export const IconLog = icon(ScrollText);
export const IconShield = icon(ShieldCheck);
export const IconUserPlus = icon(UserPlus);
