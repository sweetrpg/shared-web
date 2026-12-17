/*
 * Renders admin-web's 30-day user-history bar charts. Each `.metrics-chart[data-user-history]`
 * reads its JSON from the element whose id is in `data-user-history` (an array of
 * `{date, total_users, new_users}`), and its text from data-* attributes (localized server-side).
 *
 * - `data-series="total_users|new_users"` plots that one series, labelled by `data-label`.
 * - Without `data-series` (the older markup) only the first chart is drawn, with the total series
 *   labelled by `data-label-total` and, when `data-label-new` is present, the new-users series
 *   labelled by it.
 *
 * A series with no label is left out, so no legend or tooltip entry reads "null". When Chart.js
 * is absent, the history is empty, or no series is left, the canvas is hidden and the empty note
 * is shown.
 */
(function () {
  var SERIES_FIELDS = ["total_users", "new_users"];
  var accent = (
    getComputedStyle(document.documentElement).getPropertyValue("--color-accent") || "#7c93ff"
  ).trim();

  function text(container, attribute) {
    var value = container.getAttribute(attribute);
    return value && value.trim() ? value.trim() : "";
  }

  function color(field) {
    if (field === "new_users" && accent.indexOf("#") === 0) {
      return accent + "66";
    }
    return accent;
  }

  function seriesFor(container, isFirst) {
    var field = container.getAttribute("data-series");
    if (field) {
      return SERIES_FIELDS.indexOf(field) === -1
        ? []
        : [{ field: field, label: text(container, "data-label") }];
    }
    if (!isFirst) {
      return [];
    }
    return [
      { field: "total_users", label: text(container, "data-label-total") },
      { field: "new_users", label: text(container, "data-label-new") },
    ];
  }

  function readHistory(container) {
    var raw = document.getElementById(container.getAttribute("data-user-history"));
    try {
      var data = JSON.parse((raw && raw.textContent) || "[]");
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  function showEmpty(container) {
    var canvas = container.querySelector("canvas");
    var empty = container.querySelector(".metrics-chart-empty");
    if (canvas) {
      canvas.hidden = true;
    }
    if (empty) {
      empty.hidden = false;
    }
  }

  function render(container, isFirst) {
    var data = readHistory(container);
    var series = seriesFor(container, isFirst).filter(function (s) {
      return s.label !== "";
    });
    if (!window.Chart || data.length === 0 || series.length === 0) {
      if (container.getAttribute("data-series") || isFirst) {
        showEmpty(container);
      }
      return;
    }

    new window.Chart(container.querySelector("canvas"), {
      type: "bar",
      data: {
        labels: data.map(function (d) {
          return d.date;
        }),
        datasets: series.map(function (s) {
          return {
            label: s.label,
            data: data.map(function (d) {
              return d[s.field];
            }),
            backgroundColor: color(s.field),
          };
        }),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom" },
          tooltip: { mode: "index", intersect: false },
        },
        scales: {
          x: { ticks: { maxRotation: 0, autoSkip: true } },
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });
  }

  var containers = document.querySelectorAll(".metrics-chart[data-user-history]");
  for (var i = 0; i < containers.length; i++) {
    render(containers[i], i === 0);
  }
})();
