/** schema.org structured data. Page text and these facts both come from content/. */

export const SITE_URL = "https://mushood.axentra.dev";
export const AUTHOR = "Khawaja Muhammad Mushood";
export const JOB_TITLE = "Senior AI Engineer";
export const AXENTRA_URL = "https://axentra.dev/";

const CONTEXT = { "@context": "https://schema.org" };
const PERSON_ID = `${SITE_URL}/#person`;
const PROFILES = [
  "https://www.linkedin.com/in/khawaja-muhammad-mushood/",
  "https://github.com/mushood123",
  "https://medium.com/@khawaja.muhammad.mushood",
];
const LAHORE = { "@type": "PostalAddress", addressLocality: "Lahore", addressCountry: "Pakistan" };
const KNOWS_ABOUT = [
  "AI Engineering", "React", "React Native", "Node.js", "Express.js", "Nest.js", "TypeScript", "JavaScript",
  "PostgreSQL", "Prisma ORM", "AWS", "Redux", "Redux Toolkit", "Redux Saga", "Firebase", "CI/CD", "Jest", "Supabase",
  "Git", "GitHub", "Full-stack Development", "Mobile Development", "Web Development", "AI Automation", "Angular",
  "Python", "CSS", "Machine Learning", "Prompt Engineering",
];

const isoDate = (date) => date.toISOString().slice(0, 10);

export const absolute = (path) => (path.startsWith("/") ? `${SITE_URL}${path}` : path);

const author = { "@type": "Person", "@id": PERSON_ID, name: AUTHOR, url: `${SITE_URL}/` };

export const personSchema = (profile) => ({
  ...CONTEXT,
  "@type": "Person",
  "@id": PERSON_ID,
  name: AUTHOR,
  alternateName: "Mushood",
  url: `${SITE_URL}/`,
  image: `${SITE_URL}/assets/images/mushood.png`,
  jobTitle: JOB_TITLE,
  worksFor: {
    "@type": "Organization",
    name: "Axentra",
    url: AXENTRA_URL,
    founder: { "@type": "Person", "@id": PERSON_ID, name: AUTHOR },
  },
  alumniOf: {
    "@type": "EducationalOrganization",
    name: profile.education.school,
    location: { "@type": "Place", address: LAHORE },
  },
  address: LAHORE,
  email: "khawaja.muhammad.mushood@gmail.com",
  telephone: "+92-302-4202082",
  birthDate: "2003-06-09",
  sameAs: PROFILES,
  knowsAbout: KNOWS_ABOUT,
  hasOccupation: {
    "@type": "Occupation",
    name: JOB_TITLE,
    occupationalCategory: "15-1252.00",
    skills: "AI Engineering, React, Node.js, TypeScript, PostgreSQL, AWS, Mobile Development",
  },
  hasCredential: profile.certifications.flatMap((group) =>
    group.items.map(({ name, url, issuer }) => ({
      "@type": "EducationalOccupationalCredential",
      name,
      credentialCategory: "certificate",
      url,
      recognizedBy: { "@type": "Organization", name: issuer },
    })),
  ),
});

export const websiteSchema = (description) => ({
  ...CONTEXT,
  "@type": "WebSite",
  name: `Mushood - ${JOB_TITLE} Portfolio`,
  url: `${SITE_URL}/`,
  description,
  author,
  inLanguage: "en-US",
});

export const profilePageSchema = () => ({
  ...CONTEXT,
  "@type": "ProfilePage",
  url: `${SITE_URL}/`,
  mainEntity: {
    "@type": "Person",
    "@id": PERSON_ID,
    name: AUTHOR,
    description:
      "Senior AI Engineer and founder of Axentra, building React and React Native front ends on Node.js, Express and Nest.js services with PostgreSQL and Prisma. Work spans Redis-cached REST APIs, HIPAA-aligned platforms with JWT authentication, cross-platform mobile apps, and AI-assisted automation.",
    image: `${SITE_URL}/assets/images/mushood.png`,
    sameAs: PROFILES,
  },
});

export const experienceSchema = (experience) => ({
  ...CONTEXT,
  "@type": "ItemList",
  name: "Professional Experience",
  itemListElement: experience.map((role, i) => ({
    "@type": "ListItem",
    position: i + 1,
    item: {
      "@type": "Organization",
      name: role.company,
      url: role.url,
      employee: {
        "@type": "EmployeeRole",
        roleName: role.title,
        startDate: role.start,
        ...(role.end && { endDate: role.end }),
        description: role.summary,
        employee: author,
      },
    },
  })),
});

/** Home, then each [name, path] in turn. */
export const breadcrumbSchema = (...trail) => ({
  ...CONTEXT,
  "@type": "BreadcrumbList",
  itemListElement: [["Home", "/"], ...trail].map(([name, path], i) => ({
    "@type": "ListItem",
    position: i + 1,
    name,
    item: absolute(path),
  })),
});

const posting = (post) => ({
  "@type": "BlogPosting",
  headline: post.title,
  url: post.url,
  datePublished: isoDate(post.date),
  dateModified: isoDate(post.updated),
  description: post.excerpt,
  ...(post.cover && { image: absolute(post.cover) }),
  keywords: post.category,
  author,
});

export const postSchema = (post) => ({ ...CONTEXT, ...posting(post), mainEntityOfPage: post.url });

export const blogSchema = (posts) => ({
  ...CONTEXT,
  "@type": "Blog",
  name: `${AUTHOR} — Engineering Blog`,
  url: `${SITE_URL}/blog/`,
  author,
  blogPost: posts.map(posting),
});

const creativeWork = (project) => ({
  "@type": "CreativeWork",
  name: project.title,
  headline: project.tagline,
  description: project.excerpt,
  url: project.url,
  image: absolute(project.cover),
  genre: project.category,
  sameAs: [project.live, project.caseStudy],
  creator: { "@type": "Organization", name: "Axentra", url: AXENTRA_URL },
});

export const projectSchema = (project) => ({ ...CONTEXT, ...creativeWork(project) });

export const portfolioSchema = (projects) => ({
  ...CONTEXT,
  "@type": "ItemList",
  name: "Projects built by the Axentra team",
  itemListElement: projects.map((project, i) => ({ "@type": "ListItem", position: i + 1, url: project.url, name: project.title })),
});
