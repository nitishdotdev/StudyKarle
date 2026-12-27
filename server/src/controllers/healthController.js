function health(req, res) {
  res.set("Cache-Control", "no-store");
  res.set("X-StudyKarle-Contract", "uuid-v4;checkout=3;uploads=1");
  res.status(200).json({
    success: true,
    data: { status: "ok" },
  });
}

module.exports = {
  health: health,
};
