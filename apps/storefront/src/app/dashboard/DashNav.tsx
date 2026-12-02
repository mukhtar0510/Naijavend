'use client';

import type { ComponentType } from 'react';
import { Bike, LifeBuoy, Megaphone, PackageCheck, Palette, Truck, Wallet } from 'lucide-react';

// Lucide icons adapted to the nav's simple { size } icon type.
const IconTruck = ({ size = 17 }: { size?: number }) => <Truck size={size} aria-hidden />;
const IconBike = ({ size = 17 }: { size?: number }) => <Bike size={size} aria-hidden />;
const IconHelp = ({ size = 17 }: { size?: number }) => <LifeBuoy size={size} aria-hidden />;
const IconParcel = ({ size = 17 }: { size?: number }) => <PackageCheck size={size} aria-hidden />;
const IconPalette = ({ size = 17 }: { size?: number }) => <Palette size={size} aria-hidden />;
const IconWallet = ({ size = 17 }: { size?: number }) => <Wallet size={size} aria-hidden />;
const IconMegaphone = ({ size = 17 }: { size?: number }) => <Megaphone size={size} aria-hidden />;
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  IconHome, IconBell, IconTerminal, IconTag, IconBox, IconCart, IconCalendar,
  IconUsers, IconChat, IconChart, IconStar, IconGear, IconSpark,
} from '@/components/NavIcons';
import { UnreadBadge } from './notifications/UnreadBadge';

const ICONS: Record<string, ComponentType<{ size?: number }>> = {
  '/dashboard': IconHome,
  '/dashboard/notifications': IconBell,
  '/dashboard/pos': IconTerminal,
  '/dashboard/listings': IconTag,
  '/dashboard/design': IconPalette,
  '/dashboard/orders': IconBox,
  '/dashboard/expenses': IconWallet,
  '/dashboard/marketing': IconMegaphone,
  '/dashboard/dispatch': IconTruck,
  '/dashboard/riders': IconBike,
  '/dashboard/kwaravend-rider': IconParcel,
  '/dashboard/support': IconHelp,
  '/dashboard/bookings': IconCalendar,
  '/dashboard/customers': IconUsers,
  '/dashboard/staff': IconUsers,
  '/dashboard/chat': IconChat,
  '/dashboard/ai': IconSpark,
  '/dashboard/analytics': IconChart,
  '/dashboard/ratings': IconStar,
  '/dashboard/plan': IconSpark,
  '/dashboard/settings': IconGear,
};

// Sidebar nav with the current section highlighted. Layout is a server
// component, so the active state lives in this small client wrapper.
export function DashNav({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();

  return (
    <nav className="dash-sidebar-nav" aria-label="Seller dashboard">
      {items.map((item) => {
        const active = item.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.href);
        const Icon = ICONS[item.href];
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`dash-sidebar-link${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {Icon && <Icon />}
            <span>{item.label}</span>
            {item.href === '/dashboard/notifications' && <UnreadBadge />}
          </Link>
        );
      })}
    </nav>
  );
}
