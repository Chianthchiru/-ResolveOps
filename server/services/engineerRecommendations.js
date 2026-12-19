const CATEGORY_SPECIALIZATIONS = Object.freeze({
  Hardware: ["Hardware", "Endpoint Support"],
  Software: ["Software", "Applications"],
  Network: ["Network"],
  Security: ["Security"],
  Database: ["Database"],
  "Access Management": ["Access Management", "Identity and Access"],
  Other: [],
});

function recommendEngineers({ engineers, workloads, resolutionHistory, category }) {
  const specializations = CATEGORY_SPECIALIZATIONS[category] || [];
  return engineers.map((engineer) => {
    const workload = workloads.get(engineer._id.toString()) || { active: 0, critical: 0 };
    const historyCount = resolutionHistory.get(engineer._id.toString()) || 0;
    const engineerSpecializations = Array.isArray(engineer.specializations) ? engineer.specializations : [];
    const compatible = engineerSpecializations.some((specialization) => specializations.includes(specialization));
    const specializationScore = compatible ? 55 : 0;
    const workloadScore = Math.max(0, 25 - workload.active * 5);
    const criticalScore = Math.max(0, 15 - workload.critical * 5);
    const historyScore = historyCount >= 2 ? 5 : 0;
    const reasons = [
      compatible ? `Specialization matches ${category}` : `No listed specialization matches ${category}`,
      `${workload.active} active assigned incident${workload.active === 1 ? "" : "s"}`,
      `${workload.critical} active critical incident${workload.critical === 1 ? "" : "s"}`,
    ];
    if (historyCount >= 2) reasons.push(`${historyCount} resolved incident${historyCount === 1 ? "" : "s"} in this category`);
    return {
      engineer: { _id: engineer._id, name: engineer.name, email: engineer.email, specializations: engineerSpecializations },
      score: specializationScore + workloadScore + criticalScore + historyScore,
      activeWorkload: workload.active,
      criticalWorkload: workload.critical,
      relevantResolutions: historyCount,
      reasons,
    };
  }).sort((left, right) => right.score - left.score || left.activeWorkload - right.activeWorkload || left.engineer.name.localeCompare(right.engineer.name));
}

module.exports = { recommendEngineers };
