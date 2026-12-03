import { neverLiftedWeights } from "./posts/neverLiftedWeights";
import { howManyDaysAWeek } from "./posts/howManyDaysAWeek";
import { slowDownFormFirst } from "./posts/slowDownFormFirst";
import { farmerCarriesEveryClass } from "./posts/farmerCarriesEveryClass";
import { osteoporosisWeightLifting } from "./posts/osteoporosisWeightLifting";
import { walkingWeightLifting } from "./posts/walkingWeightLifting";
import { tooLateToStart } from "./posts/tooLateToStart";

// The Daily Rep only. Older pre-system posts were removed 2026-12-02
// (Gavin approved); their URLs redirect to /blog/start-here in next.config.js.
export const blogPosts = [
  neverLiftedWeights,
  howManyDaysAWeek,
  tooLateToStart,
  walkingWeightLifting,
  osteoporosisWeightLifting,
  farmerCarriesEveryClass,
  slowDownFormFirst,
];

export const getFeaturedPost = () => blogPosts.find((post) => post.featured);
export const getPostById = (id) => blogPosts.find((post) => post.id === id);
export const getPostsByCategory = (category) => {
  if (category === "all") return blogPosts;
  return blogPosts.filter((post) => post.category === category);
};
