function health(req, res) {
  res.set("Cache-Control", "no-store");
  res.status(200).json({
    success: true,
    data: { status: "ok", resourceIdentity: "uuid-v4", checkoutVersion: 3, uploadOperations: true },
  });
}

module.exports = {
  health: health,
};
