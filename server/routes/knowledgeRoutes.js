const express = require("express");
const { createArticle, listArticles, recommendArticles, updateArticleStatus } = require("../controllers/knowledgeController");
const { authenticate } = require("../middleware/auth");

function createKnowledgeRouter() {
  const router = express.Router();
  router.use(authenticate);
  router.get("/articles", listArticles);
  router.post("/articles", createArticle);
  router.post("/recommendations", recommendArticles);
  router.patch("/articles/:id/status", updateArticleStatus);
  return router;
}

module.exports = createKnowledgeRouter;
