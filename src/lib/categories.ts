import {
  BookOpenText,
  BrainCircuit,
  ChartNoAxesCombined,
  Blocks,
  NotebookPen,
  LibraryBig,
  GraduationCap,
  Languages,
  Landmark,
  Microscope,
  Scale,
  HeartHandshake,
  Heart,
  Map,
  CookingPot,
  Compass,
  BookA,
  Music,
  Dumbbell,
  Newspaper,
  BookMarked,
  Sprout,
  type LucideIcon,
} from 'lucide-react';
import categoryDefinitions from '../../data/book-categories.json';

const icons: Record<string, LucideIcon> = {
  'thieu-nhi': Blocks,
  'van-hoc-trong-nuoc': BookOpenText,
  'giao-khoa-tham-khao': GraduationCap,
  'manga-comic': BookMarked,
  'tam-ly-ky-nang-song': BrainCircuit,
  'sach-hoc-ngoai-ngu': Languages,
  'kinh-te-chinh-tri-phap-ly': ChartNoAxesCombined,
  'lich-su-dia-ly-ton-giao': Landmark,
  'khoa-hoc-ky-thuat': Microscope,
  'chinh-tri-phap-ly-triet-hoc': Scale,
  'nuoi-day-con': HeartHandshake,
  'dam-my': Heart,
  'tieu-su-hoi-ky': NotebookPen,
  'van-hoa-nghe-thuat-du-lich': Map,
  'nu-cong-gia-chanh': CookingPot,
  'phong-thuy-kinh-dich': Compass,
  'tu-dien': BookA,
  'am-nhac-my-thuat-thoi-trang': Music,
  'the-duc-the-thao-giai-tri': Dumbbell,
  'bao-tap-chi': Newspaper,
  'giao-trinh': GraduationCap,
  'lam-vuon-thu-nuoi': Sprout,
};

export const bookCategories = categoryDefinitions.map(({ name, slug }) => ({
  name,
  icon: icons[slug] || LibraryBig,
}));

export function categoryIcon(name: string) {
  return bookCategories.find((category) => category.name === name)?.icon || LibraryBig;
}
