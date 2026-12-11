import { motion } from "framer-motion";
import { FaCalendarAlt, FaArrowRight } from "react-icons/fa";
import { getCategoryIcon } from "./utils/categoryIcons";
import BlogTitleCard from "./BlogTitleCard"; // Title card as real HTML text

export default function BlogFeatured({ posts = [], handlePostSelect }) {
  // Add a guard clause at the top
  if (!posts || !posts.length) {
    return (
      <div className="text-white/60 text-center py-10">
        No featured posts available
      </div>
    );
  }

  const featuredPost = posts[0]; // Assuming the first post is the featured one

  return (
    <motion.div
      className="mb-16"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6 }}
    >
      {/* Real link to the featured post's own page; the click still opens
          it in-page (preventDefault), so behavior is unchanged. */}
      <div className="featured-post-border-container">
        <a
          href={`/blog/${featuredPost.id}`}
          className="block relative overflow-hidden rounded-2xl bg-gradient-to-b from-black/40 to-navy/40 backdrop-blur-sm shadow-xl cursor-pointer hover:shadow-royal/10 transition-all duration-300"
          onClick={(e) => {
            e.preventDefault();
            handlePostSelect(featuredPost);
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-br from-royal/10 to-transparent opacity-30"></div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Title card section: the card as live HTML text, centered
                in the slot at its native 16:9. No overlay badges: the
                card itself carries the Daily Rep masthead, category
                chip and title. */}
            <div className="relative h-64 lg:h-auto overflow-hidden bg-gradient-to-br from-black/80 to-navy/80 flex items-center">
              <BlogTitleCard post={featuredPost} />
            </div>

            {/* Content section */}
            <div className="p-8 lg:p-10 flex flex-col justify-center">
              <div className="flex items-center text-sm text-white/70 mb-3">
                <FaCalendarAlt className="text-royal-light mr-2" />
                <span>{featuredPost.date}</span>
                <span className="px-2">•</span>
                <span>{featuredPost.readTime}</span>
              </div>

              <h2 className="text-2xl md:text-3xl font-bold text-white mb-4 group-hover:text-royal-light transition-colors">
                {featuredPost.title}
              </h2>

              <p className="text-white/80 mb-6">{featuredPost.excerpt}</p>

              {/* 
                Keep the button but make it a div to prevent nested interactive elements 
                We've added the onClick handler to the entire card above
              */}
              <div className="inline-flex items-center text-royal-light group w-fit">
                Read Full Article
                <FaArrowRight className="ml-2 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </div>
        </a>
      </div>
    </motion.div>
  );
}