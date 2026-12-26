import { knowIfGettingStronger } from "./posts/knowIfGettingStronger";
import { seniorsLiftHeavy } from "./posts/seniorsLiftHeavy";
import { balanceExercisesHowOften } from "./posts/balanceExercisesHowOften";
import { howMuchWeightStartWith } from "./posts/howMuchWeightStartWith";
import { doctorsOkBeforeStart } from "./posts/doctorsOkBeforeStart";
import { equipmentAndSpaceAtHome } from "./posts/equipmentAndSpaceAtHome";
import { getInShapeBeforeStart } from "./posts/getInShapeBeforeStart";
import { setsAndRepsBeginner } from "./posts/setsAndRepsBeginner";
import { kneesHurtOnStairs } from "./posts/kneesHurtOnStairs";
import { sorenessOrPain } from "./posts/sorenessOrPain";
import { nobodyWatchingOnline } from "./posts/nobodyWatchingOnline";
import { willLiftingMakeMeBulky } from "./posts/willLiftingMakeMeBulky";
import { arthritisJointPain } from "./posts/arthritisJointPain";
import { hipOrKneeReplacement } from "./posts/hipOrKneeReplacement";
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
  knowIfGettingStronger,
  seniorsLiftHeavy,
  balanceExercisesHowOften,
  howMuchWeightStartWith,
  doctorsOkBeforeStart,
  equipmentAndSpaceAtHome,
  getInShapeBeforeStart,
  setsAndRepsBeginner,
  kneesHurtOnStairs,
  sorenessOrPain,
  nobodyWatchingOnline,
  willLiftingMakeMeBulky,
  arthritisJointPain,
  hipOrKneeReplacement,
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

// Internal linking (traffic system, 2026-12-03): every post links to
// 2-3 sibling posts so readers and Google get a path between related
// questions instead of a dead end at the guide CTA. Explicit `related`
// ids on the post win; missing/short lists fill from same-cluster posts,
// then same-category, then the rest, in list order — so a newly published post
// gets related links automatically even before anyone curates them.
export const getRelatedPosts = (post, limit = 3) => {
  if (!post) return [];
  const picked = [];
  const add = (candidate) => {
    if (
      candidate &&
      candidate.id !== post.id &&
      !picked.some((p) => p.id === candidate.id) &&
      picked.length < limit
    ) {
      picked.push(candidate);
    }
  };
  (post.related || []).forEach((id) => add(getPostById(id)));
  if (post.cluster) blogPosts.filter((p) => p.cluster === post.cluster).forEach(add);
  blogPosts.filter((p) => p.category === post.category).forEach(add);
  blogPosts.forEach(add);
  return picked;
};
