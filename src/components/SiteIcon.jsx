import React from 'react';
import {
  Album, Antenna, Award, BookOpen, Bot, Briefcase, Building2, CalendarDays, Camera, CircleHelp, CircuitBoard, Code,
  Cpu, FlaskConical, Globe, GraduationCap, Hash, Heart, Image, Images, LayoutGrid, Lightbulb, MapPin, Megaphone, Mic,
  Microchip, MousePointerClick, Radio, Rocket, Sparkles, Star, Target, Ticket, Trophy, Type, Users, Video, Wifi, Wrench, Zap,
} from 'lucide-react';

/** Icons an admin can choose for cards: [name, words, icon]. */
const CHOICES = [
  ['sparkles', 'Sparkles', Sparkles],
  ['star', 'Star', Star],
  ['wrench', 'Tools', Wrench],
  ['zap', 'Lightning', Zap],
  ['cpu', 'Processor', Cpu],
  ['microchip', 'Chip', Microchip],
  ['circuit', 'Circuit board', CircuitBoard],
  ['antenna', 'Antenna', Antenna],
  ['radio', 'Radio signal', Radio],
  ['wifi', 'Wi-Fi', Wifi],
  ['bot', 'Robot', Bot],
  ['code', 'Code', Code],
  ['flask', 'Experiment', FlaskConical],
  ['lightbulb', 'Idea', Lightbulb],
  ['rocket', 'Rocket', Rocket],
  ['target', 'Target', Target],
  ['trophy', 'Trophy', Trophy],
  ['award', 'Award', Award],
  ['book', 'Book', BookOpen],
  ['graduation', 'Graduation cap', GraduationCap],
  ['users', 'People', Users],
  ['briefcase', 'Career', Briefcase],
  ['building', 'Building', Building2],
  ['globe', 'Globe', Globe],
  ['calendar', 'Calendar', CalendarDays],
  ['ticket', 'Ticket', Ticket],
  ['mic', 'Microphone', Mic],
  ['megaphone', 'Megaphone', Megaphone],
  ['camera', 'Camera', Camera],
  ['heart', 'Heart', Heart],
];

const ICONS = {
  ...Object.fromEntries(CHOICES.map(([name, , Icon]) => [name, Icon])),
  // Only for the admin's list of section types
  text: Type, image: Image, images: Images, grid: LayoutGrid, hash: Hash, help: CircleHelp,
  video: Video, pointer: MousePointerClick, map: MapPin, album: Album,
};

export const ICON_OPTIONS = [['', 'No icon'], ...CHOICES.map(([name, words]) => [name, words])];

export default function SiteIcon({ name, ...props }) {
  const Icon = ICONS[name];
  return Icon ? <Icon aria-hidden="true" {...props} /> : null;
}
