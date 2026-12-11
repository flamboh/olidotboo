import type { ImageMetadata } from "astro";
import albumListeningClubMp4 from "@/assets/design/album-listening-club.mp4";
import albumListeningClub from "@/assets/design/album-listening-club.png";
import albumListeningClubWebm from "@/assets/design/album-listening-club.webm";
import pleaseGodForbidMp4 from "@/assets/design/please-god-forbid.mp4";
import pleaseGodForbid from "@/assets/design/please-god-forbid.png";
import pleaseGodForbidWebm from "@/assets/design/please-god-forbid.webm";
import quackhacksMp4 from "@/assets/design/quackhacks.mp4";
import quackhacks from "@/assets/design/quackhacks.png";
import quackhacksWebm from "@/assets/design/quackhacks.webm";
import t3CodeOg from "@/assets/design/t3-code-og.png";
import tagium from "@/assets/design/tagium.png";
import theStoningMp4 from "@/assets/design/the-stoning.mp4";
import theStoning from "@/assets/design/the-stoning.png";
import theStoningWebm from "@/assets/design/the-stoning.webm";
import albumListeningClubIcon from "@/assets/icons/album-listening-club.png";
import crescentIcon from "@/assets/icons/crescent.png";
import githubIcon from "@/assets/icons/github.svg";
import instagramIcon from "@/assets/icons/instagram.svg";
import linkedinIcon from "@/assets/icons/linkedin.svg";
import mailIcon from "@/assets/icons/mail.svg";
import pleaseGodForbidIcon from "@/assets/icons/please-god-forbid.png";
import quackhacksIcon from "@/assets/icons/quackhacks.svg";
import t3CodeIcon from "@/assets/icons/t3-code.svg";
import tagiumIcon from "@/assets/icons/tagium.svg";
import theStoningIcon from "@/assets/icons/the-stoning.png";
import twitterIcon from "@/assets/icons/twitter.svg";

export const email = "hi@oli.boo";

export const MailIcon = mailIcon;

export const socials = [
  {
    label: "Twitter",
    href: "https://x.com/flambohh",
    Icon: twitterIcon,
    color: "#1d9bf0",
  },
  {
    label: "GitHub",
    href: "https://github.com/flamboh",
    Icon: githubIcon,
    color: "currentColor",
  },
  {
    label: "Instagram",
    href: "https://instagram.com/flamb0h",
    Icon: instagramIcon,
    color: "#e4405f",
  },
  {
    label: "LinkedIn",
    href: "https://linkedin.com/in/oliboo",
    Icon: linkedinIcon,
    color: "#0a66c2",
  },
];

export interface Mention {
  name: string;
  href?: string;
  icon?: ImageMetadata;
}

export const mentions = {
  crescent: {
    name: "Crescent",
    href: "https://crescent.app",
    icon: crescentIcon,
  },
  t3Code: {
    name: "T3 Code",
    href: "https://github.com/pingdotgg/t3code",
    icon: t3CodeIcon,
  },
  juno: { name: "Juno's", href: "https://www.instagram.com/chiefjuno/" },
  pleaseGodForbid: {
    name: "please god forbid",
    href: "https://pleasegodforbid.com",
    icon: pleaseGodForbidIcon,
  },
  albumListeningClub: {
    name: "Album Listening Club",
    href: "https://uoalbum.club",
    icon: albumListeningClubIcon,
  },
  tagium: {
    name: "tagium",
    href: "https://tagium.app/",
    icon: tagiumIcon,
  },
} satisfies Record<string, Mention>;

export interface Role {
  title: string;
  period: string;
}

export interface Entry {
  title: string;
  href?: string;
  icon?: ImageMetadata;
  roles: Role[];
}

export const experience: Entry[] = [
  {
    title: mentions.crescent.name,
    href: mentions.crescent.href,
    icon: mentions.crescent.icon,
    roles: [{ title: "Member of Technical Staff", period: "Now" }],
  },
  {
    title: mentions.t3Code.name,
    href: mentions.t3Code.href,
    icon: mentions.t3Code.icon,
    roles: [{ title: "Contributor", period: "Now" }],
  },
  {
    title: "QuackHacks",
    href: "https://quackhacks.org",
    icon: quackhacksIcon,
    roles: [
      { title: "Director of Finance", period: "Now" },
      { title: "Software Engineer", period: "Earlier" },
    ],
  },
  {
    title: "Oregon Networking Research Group",
    href: "https://onrg.gitlab.io/",
    roles: [{ title: "Undergraduate Researcher", period: "Now" }],
  },
];

export interface Work {
  title: string;
  href: string;
  icon: ImageMetadata;
  image: ImageMetadata;
  video?: { webm: string; mp4: string };
  description: string;
  descriptionLink?: { text: string; href: string };
}

export const works: Work[] = [
  {
    title: mentions.pleaseGodForbid.name,
    href: mentions.pleaseGodForbid.href,
    icon: mentions.pleaseGodForbid.icon,
    image: pleaseGodForbid,
    video: { webm: pleaseGodForbidWebm, mp4: pleaseGodForbidMp4 },
    description:
      "Interactive puzzle concoction, designed and built just for Juno's album rollout.",
    descriptionLink: { text: mentions.juno.name, href: mentions.juno.href },
  },
  {
    title: mentions.tagium.name,
    href: mentions.tagium.href,
    icon: mentions.tagium.icon,
    image: tagium,
    description: "Save tracks you love and update metadata all in the browser.",
  },
  {
    title: mentions.albumListeningClub.name,
    href: mentions.albumListeningClub.href,
    icon: mentions.albumListeningClub.icon,
    image: albumListeningClub,
    video: { webm: albumListeningClubWebm, mp4: albumListeningClubMp4 },
    description:
      "Homepage for Album Listening Club with a 3D vinyl matching the weekly album.",
  },
  {
    title: "The Stoning",
    href: "https://thestoning.net",
    icon: theStoningIcon,
    image: theStoning,
    video: { webm: theStoningWebm, mp4: theStoningMp4 },
    description:
      "Bold Constructivist-inspired hero section showing off students' articles at The Stoning.",
  },
  {
    title: "QuackHacks",
    href: "https://quackhacks.org",
    icon: quackhacksIcon,
    image: quackhacks,
    video: { webm: quackhacksWebm, mp4: quackhacksMp4 },
    description:
      "Landing page for QuackHacks with a cute physics duck on the water.",
  },
  {
    title: "T3 Code Embed Image",
    href: "https://t3.codes",
    icon: t3CodeIcon,
    image: t3CodeOg,
    description: "A custom Open Graph image contributed to T3 Code.",
  },
];
