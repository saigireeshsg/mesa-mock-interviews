import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mock Interview Prep",
    short_name: "Interview Prep",
    description: "Book mocks, prep, and give or read feedback.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#f6f4ef",
    theme_color: "#141414",
    icons: [
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My mocks (student)", url: "/student/mocks" },
      { name: "Mocks (interviewer)", url: "/interviewer/mocks" },
    ],
  };
}
