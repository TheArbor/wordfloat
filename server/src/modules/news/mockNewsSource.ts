import type { NewsCandidate, NewsSource } from "./newsSource";

const MOCK_STORIES: Array<{ title: string; summary: string; source: string }> = [
  {
    title: "China expands smart factory pilot program",
    summary:
      "A new batch of smart factories will use robotics and data platforms to improve energy efficiency and worker safety.",
    source: "CGTN (mock)",
  },
  {
    title: "Cross-border rail service adds new routes",
    summary:
      "The cargo rail network added routes linking inland cities with ports, cutting delivery times for exporters.",
    source: "CGTN (mock)",
  },
  {
    title: "Students design low-cost water sensors",
    summary:
      "University teams built affordable sensors that monitor water quality in rivers and send alerts to local communities.",
    source: "China Daily (mock)",
  },
  {
    title: "Museum opens digital archive of ancient maps",
    summary:
      "The archive lets visitors explore high-resolution maps and learn how trade routes changed over centuries.",
    source: "People's Daily Online (mock)",
  },
  {
    title: "City tests quieter electric buses",
    summary:
      "A pilot program replaced diesel buses with electric models to reduce noise and air pollution in crowded districts.",
    source: "Global Times (mock)",
  },
  {
    title: "Rural clinic uses remote diagnosis",
    summary:
      "Doctors in city hospitals review scans from rural clinics, helping patients receive advice without long journeys.",
    source: "CGTN (mock)",
  },
  {
    title: "Researchers map coastal wetlands",
    summary:
      "A survey recorded bird populations and plant coverage, giving planners better data for protecting wetlands.",
    source: "Shanghai Daily (mock)",
  },
  {
    title: "Startup turns food waste into packaging",
    summary:
      "The company converts plant waste into compostable containers for restaurants and delivery services.",
    source: "CGTN (mock)",
  },
  {
    title: "Community libraries extend evening hours",
    summary:
      "Several neighborhood libraries now stay open later so students and workers can use reading rooms after school.",
    source: "China Daily (mock)",
  },
  {
    title: "Solar roofs power mountain schools",
    summary:
      "Solar panels and battery storage provide reliable electricity for classrooms in remote mountain areas.",
    source: "CGTN (mock)",
  },
];

export class MockNewsSource implements NewsSource {
  readonly name = "mock-news";

  constructor(private readonly now: () => Date = () => new Date()) {}

  async fetch(topics: string[], _sinceDays: number): Promise<NewsCandidate[]> {
    const now = this.now();
    const normalizedTopics = topics.map((topic) => topic.toLowerCase()).filter(Boolean);
    return MOCK_STORIES.filter((story) => {
      if (normalizedTopics.length === 0) return true;
      const text = `${story.title} ${story.summary}`.toLowerCase();
      return normalizedTopics.some((topic) => text.includes(topic));
    }).map((story, index) => ({
      url: `https://mock.local/news/${index + 1}`,
      title: story.title,
      summary: story.summary,
      source: story.source,
      publishedAt: new Date(now.getTime() - (index + 1) * 3600 * 1000).toISOString(),
    }));
  }
}