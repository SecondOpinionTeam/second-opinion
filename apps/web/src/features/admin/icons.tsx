import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0 fill-none stroke-current stroke-[1.8]"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export const PeopleIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.8 20c.4-3.6 2.9-5.5 6.2-5.500s5.8 1.9 6.2 5.500M16 4.800a3.5 3.5 0 0 1 0 6.400M18 14.900c1.9.8 3 2.5 3.3 5.1" />
  </Icon>
);

export const MenuIcon = ({ isOpen }: { isOpen: boolean }) => (
  <Icon>
    <path d={isOpen ? 'M5 5l14 14M19 5L5 19' : 'M3.5 6.500h17M3.5 12h17M3.5 17.500h17'} />
  </Icon>
);

export const MailIcon = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M4 7l8 6 8-6" />
  </Icon>
);

export const PhoneIcon = () => (
  <Icon>
    <path d="M4 20l1.2-4A8.5 8.5 0 1 1 8.3 18.900zM9 9.500c.3 2.6 2.7 5 5.3 5.3" />
  </Icon>
);

export const WarningIcon = () => (
  <Icon>
    <path d="M12 4L2.8 19.500h18.400zM12 10v4.500M12 17v.1" />
  </Icon>
);

export const ArrowIcon = () => (
  <Icon>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);
