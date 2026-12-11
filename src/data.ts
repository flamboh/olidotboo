import type { ImageMetadata } from "astro";
import albumListeningClubMp4 from "@/assets/design/album-listening-club.mp4";
import albumListeningClub from "@/assets/design/album-listening-club.png";
import albumListeningClubWebm from "@/assets/design/album-listening-club.webm";
import albumListeningClubIcon from "@/assets/icons/album-listening-club.png";
import quackhacksIcon from "@/assets/icons/quackhacks.svg";
import t3CodeIcon from "@/assets/icons/t3-code.svg";
import tagiumIcon from "@/assets/icons/tagium.svg";
import theStoningIcon from "@/assets/icons/the-stoning.png";
import pleaseGodForbidMp4 from "@/assets/design/please-god-forbid.mp4";
import pleaseGodForbid from "@/assets/design/please-god-forbid.png";
import pleaseGodForbidWebm from "@/assets/design/please-god-forbid.webm";
import quackhacksMp4 from "@/assets/design/quackhacks.mp4";
import quackhacks from "@/assets/design/quackhacks.png";
import quackhacksWebm from "@/assets/design/quackhacks.webm";
import t3CodeOg from "@/assets/design/t3-code-og.png";
import theStoningMp4 from "@/assets/design/the-stoning.mp4";
import theStoning from "@/assets/design/the-stoning.png";
import theStoningWebm from "@/assets/design/the-stoning.webm";

export const email = "hi@oli.boo";

export const socials = [
  { label: "GitHub", href: "https://github.com/flamboh" },
  { label: "Twitter", href: "https://x.com/flambohh" },
  { label: "Instagram", href: "https://instagram.com/flamb0h" },
  { label: "LinkedIn", href: "https://linkedin.com/in/oliboo" },
];

export interface Role {
  title: string;
  period?: string;
}

export interface Entry {
  title: string;
  href?: string;
  icon?: ImageMetadata;
  roles?: Role[];
  description?: string;
}

export const experience: Entry[] = [
  {
    title: "Crescent",
    roles: [{ title: "Member of Technical Staff" }],
  },
  {
    title: "T3 Code",
    href: "https://github.com/pingdotgg/t3code",
    icon: t3CodeIcon,
    roles: [{ title: "Contributor" }],
  },
  {
    title: "QuackHacks",
    href: "https://quackhacks.org/",
    icon: quackhacksIcon,
    roles: [
      { title: "Director of Finance", period: "Now" },
      { title: "Software Engineer", period: "Earlier" },
    ],
  },
  {
    title: "Oregon Networking Research Group",
    href: "https://onrg.gitlab.io/",
    roles: [{ title: "Undergraduate Researcher" }],
  },
];

export const projects: Entry[] = [
  {
    title: "tagium",
    href: "https://tagium.app/",
    icon: tagiumIcon,
    description: "Save tracks you love and update metadata all in the browser.",
  },
  {
    title: "ATLANTIS",
    href: "https://atlantis-landing.oliver-boorstein.workers.dev/",
    description:
      "Process and explore network telemetry, built under NSF REU support.",
  },
  {
    title: "Album Listening Club",
    href: "https://uoalbum.club",
    icon: albumListeningClubIcon,
    description:
      "Social music discovery and live events at the University of Oregon.",
  },
  {
    title: "The Stoning",
    href: "https://thestoning.net",
    icon: theStoningIcon,
    description: "Alternative music publication for Album Listening Club.",
  },
];

export interface DesignWork {
  title: string;
  href: string;
  image: ImageMetadata;
  video?: { webm: string; mp4: string };
  description: string;
  descriptionLink?: { text: string; href: string };
}

export const design: DesignWork[] = [
  {
    title: "please god forbid",
    href: "https://pleasegodforbid.com",
    image: pleaseGodForbid,
    video: { webm: pleaseGodForbidWebm, mp4: pleaseGodForbidMp4 },
    description:
      "Interactive puzzle concoction, designed and built just for Juno's album rollout.",
    descriptionLink: {
      text: "Juno's",
      href: "https://www.instagram.com/chiefjuno/",
    },
  },
  {
    title: "T3 Code Embed Image",
    href: "https://t3.codes",
    image: t3CodeOg,
    description: "A custom Open Graph image contributed to T3 Code.",
  },
  {
    title: "Album Listening Club",
    href: "https://uoalbum.club",
    image: albumListeningClub,
    video: { webm: albumListeningClubWebm, mp4: albumListeningClubMp4 },
    description:
      "Homepage for Album Listening Club with a 3D vinyl matching the weekly album.",
  },
  {
    title: "QuackHacks",
    href: "https://quackhacks.org",
    image: quackhacks,
    video: { webm: quackhacksWebm, mp4: quackhacksMp4 },
    description:
      "Landing page for QuackHacks with a cute physics duck on the water.",
  },
  {
    title: "The Stoning",
    href: "https://thestoning.net",
    image: theStoning,
    video: { webm: theStoningWebm, mp4: theStoningMp4 },
    description:
      "Bold Constructivist-inspired hero section showing off students' articles at The Stoning.",
  },
];
