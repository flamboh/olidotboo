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
import tagium from "@/assets/design/tagium-library.png";
import theStoningMp4 from "@/assets/design/the-stoning.mp4";
import theStoning from "@/assets/design/the-stoning.png";
import theStoningWebm from "@/assets/design/the-stoning.webm";
import albumListeningClubIcon from "@/assets/icons/album-listening-club.png";
import crescentIcon from "@/assets/icons/crescent.svg";
import githubIcon from "@/assets/icons/github.svg";
import instagramIcon from "@/assets/icons/instagram.svg";
import linkedinIcon from "@/assets/icons/linkedin.svg";
import mailIcon from "@/assets/icons/mail.svg";
import pleaseGodForbidIcon from "@/assets/icons/please-god-forbid.png";
import oregonIcon from "@/assets/icons/oregon.svg";
import quackhacksIcon from "@/assets/icons/quackhacks.svg";
import t3CodeIcon from "@/assets/icons/t3-code.svg";
import tagiumIcon from "@/assets/icons/tagium.svg";
import theStoningIcon from "@/assets/icons/the-stoning.png";
import twitterIcon from "@/assets/icons/twitter.svg";
import uoregonIcon from "@/assets/icons/uoregon.svg";
import site from "@/content/site.json";

export const email = "hi@oli.boo";

export const MailIcon = mailIcon;

export const socials = [
  {
    key: "twitter",
    name: "Twitter",
    label: site.socials.twitter,
    href: "https://x.com/flambohh",
    Icon: twitterIcon,
    color: "#1d9bf0",
  },
  {
    key: "github",
    name: "GitHub",
    label: site.socials.github,
    href: "https://github.com/flamboh",
    Icon: githubIcon,
    color: "currentColor",
  },
  {
    key: "instagram",
    name: "Instagram",
    label: site.socials.instagram,
    href: "https://instagram.com/flamb0h",
    Icon: instagramIcon,
    color: "#e4405f",
  },
  {
    key: "linkedin",
    name: "LinkedIn",
    label: site.socials.linkedin,
    href: "https://linkedin.com/in/oliboo",
    Icon: linkedinIcon,
    color: "#0a66c2",
  },
];

export interface Mention {
  name: string;
  href?: string;
  icon?: ImageMetadata;
  blurb: string;
}

export const mentions = {
  crescent: {
    name: site.mentions.crescent,
    blurb: site.blurbs.crescent,
    href: "https://crescentcares.com",
    icon: crescentIcon,
  },
  t3Code: {
    name: site.mentions.t3Code,
    blurb: site.blurbs.t3Code,
    href: "https://github.com/pingdotgg/t3code",
    icon: t3CodeIcon,
  },
  juno: {
    name: site.mentions.juno,
    blurb: site.blurbs.juno,
    href: "https://www.instagram.com/chiefjuno/",
  },
  pleaseGodForbid: {
    name: site.mentions.pleaseGodForbid,
    blurb: site.blurbs.pleaseGodForbid,
    href: "https://pleasegodforbid.com",
    icon: pleaseGodForbidIcon,
  },
  albumListeningClub: {
    name: site.mentions.albumListeningClub,
    blurb: site.blurbs.albumListeningClub,
    href: "https://uoalbum.club",
    icon: albumListeningClubIcon,
  },
  tagium: {
    name: site.mentions.tagium,
    blurb: site.works.tagium.description,
    href: "https://tagium.app/",
    icon: tagiumIcon,
  },
  uoregon: {
    name: site.mentions.uoregon,
    blurb: site.blurbs.uoregon,
    href: "https://www.uoregon.edu",
    icon: uoregonIcon,
  },
} satisfies Record<string, Mention>;

export const introTokens = [...Object.keys(mentions), "email", "internet"];

export interface Role {
  title: string;
  description: string;
}

export interface Entry {
  key: string;
  title: string;
  titlePath: string;
  blurb: string;
  href?: string;
  icon?: ImageMetadata;
  roles: Role[];
}

export const experience: Entry[] = [
  {
    key: "crescent",
    title: mentions.crescent.name,
    titlePath: "mentions.crescent",
    blurb: mentions.crescent.blurb,
    href: mentions.crescent.href,
    icon: mentions.crescent.icon,
    roles: site.experience.crescent.roles,
  },
  {
    key: "t3Code",
    title: mentions.t3Code.name,
    titlePath: "mentions.t3Code",
    blurb: mentions.t3Code.blurb,
    href: mentions.t3Code.href,
    icon: mentions.t3Code.icon,
    roles: site.experience.t3Code.roles,
  },
  {
    key: "quackhacks",
    title: site.experience.quackhacks.title,
    titlePath: "experience.quackhacks.title",
    blurb: site.blurbs.quackhacks,
    href: "https://quackhacks.org",
    icon: quackhacksIcon,
    roles: site.experience.quackhacks.roles,
  },
  {
    key: "onrg",
    title: site.experience.onrg.title,
    titlePath: "experience.onrg.title",
    blurb: site.blurbs.onrg,
    href: "https://onrg.gitlab.io/",
    icon: oregonIcon,
    roles: site.experience.onrg.roles,
  },
];

export interface Work {
  key: string;
  title: string;
  titlePath: string;
  href: string;
  icon: ImageMetadata;
  image: ImageMetadata;
  video?: { webm: string; mp4: string };
  description: string;
  descriptionLink?: { text: string; href: string };
}

export const works: Work[] = [
  {
    key: "pleaseGodForbid",
    title: mentions.pleaseGodForbid.name,
    titlePath: "mentions.pleaseGodForbid",
    href: mentions.pleaseGodForbid.href,
    icon: mentions.pleaseGodForbid.icon,
    image: pleaseGodForbid,
    video: { webm: pleaseGodForbidWebm, mp4: pleaseGodForbidMp4 },
    description: site.works.pleaseGodForbid.description,
    descriptionLink: { text: mentions.juno.name, href: mentions.juno.href },
  },
  {
    key: "tagium",
    title: mentions.tagium.name,
    titlePath: "mentions.tagium",
    href: mentions.tagium.href,
    icon: mentions.tagium.icon,
    image: tagium,
    description: site.works.tagium.description,
  },
  {
    key: "albumListeningClub",
    title: mentions.albumListeningClub.name,
    titlePath: "mentions.albumListeningClub",
    href: mentions.albumListeningClub.href,
    icon: mentions.albumListeningClub.icon,
    image: albumListeningClub,
    video: { webm: albumListeningClubWebm, mp4: albumListeningClubMp4 },
    description: site.works.albumListeningClub.description,
  },
  {
    key: "theStoning",
    title: site.works.theStoning.title,
    titlePath: "works.theStoning.title",
    href: "https://thestoning.net",
    icon: theStoningIcon,
    image: theStoning,
    video: { webm: theStoningWebm, mp4: theStoningMp4 },
    description: site.works.theStoning.description,
  },
  {
    key: "quackhacks",
    title: site.works.quackhacks.title,
    titlePath: "works.quackhacks.title",
    href: "https://quackhacks.org",
    icon: quackhacksIcon,
    image: quackhacks,
    video: { webm: quackhacksWebm, mp4: quackhacksMp4 },
    description: site.works.quackhacks.description,
  },
  {
    key: "t3CodeOg",
    title: site.works.t3CodeOg.title,
    titlePath: "works.t3CodeOg.title",
    href: "https://t3.codes",
    icon: t3CodeIcon,
    image: t3CodeOg,
    description: site.works.t3CodeOg.description,
  },
];
