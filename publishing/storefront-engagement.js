(() => {
  "use strict";
  const SUPABASE_URL = "https://xhjtvtnhimqjgdmrxbzf.supabase.co";
  const SUPABASE_KEY = "sb_publishable_aNNnBlHcl-GMv3Mh5_UnCwA_hZ7jUkxw";
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
    "Content-Type": "application/json"
  };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  async function recordVisit() {
    try {
      const today = new Date().toISOString().slice(0,10);
      if (localStorage.getItem("orbital_visit_recorded_v2") === today) return;
      let visitorKey = localStorage.getItem("orbital_visitor_key");
      if (!visitorKey) {
        visitorKey = crypto.randomUUID();
        localStorage.setItem("orbital_visitor_key", visitorKey);
      }
      let referrerHost = "";
      try { referrerHost = document.referrer ? new URL(document.referrer).hostname : ""; } catch {}
      const response = await fetch(SUPABASE_URL + "/rest/v1/orbital_site_visits", {
        method: "POST",
        headers: {...headers, Prefer:"return=minimal"},
        body: JSON.stringify({visitor_key:visitorKey,path:"/publishing/",referrer_host:referrerHost})
      });
      if (response.ok || response.status === 409) localStorage.setItem("orbital_visit_recorded_v2", today);
    } catch {}
  }

  async function loadReviews(productId, feed, summary) {
    const url = SUPABASE_URL + "/rest/v1/orbital_book_reviews?select=reviewer_name,rating,review_text,created_at&product_id=eq." +
      encodeURIComponent(productId) + "&status=eq.approved&order=created_at.desc&limit=10";
    try {
      const response = await fetch(url, {headers});
      if (!response.ok) throw new Error("Could not load reviews");
      const rows = await response.json();
      const reviews = Array.isArray(rows) ? rows : [];
      const average = reviews.length ? reviews.reduce((sum, row) => sum + Number(row.rating), 0) / reviews.length : 0;
      summary.textContent = reviews.length
        ? average.toFixed(1) + " / 5 · " + reviews.length + " recent review" + (reviews.length === 1 ? "" : "s")
        : "No ratings yet";
      feed.innerHTML = reviews.length ? reviews.map(row =>
        "<article class='review-entry'><div class='review-stars'>" + "★".repeat(row.rating) +
        "<span>" + "☆".repeat(5-row.rating) + "</span></div><strong>" + esc(row.reviewer_name) +
        "</strong><p>" + esc(row.review_text) + "</p></article>"
      ).join("") : "<p class='review-empty'>Be the first to share a thoughtful review.</p>";
    } catch {
      summary.textContent = "";
      feed.textContent = "Reviews are temporarily unavailable.";
    }
  }

  function attachReviewPanel(card) {
    if (card.dataset.reviewsReady === "true") return;
    const productId = card.dataset.productId;
    const slug = card.dataset.productSlug;
    if (!productId || !slug) return;
    card.dataset.reviewsReady = "true";
    const section = document.createElement("section");
    section.className = "reader-reviews";
    section.innerHTML =
      "<div class='review-head'><strong>Reader reviews</strong><span class='review-summary'>Loading ratings…</span></div>" +
      "<div class='review-feed'>Loading approved reviews…</div>" +
      "<form class='review-form'>" +
      "<div class='review-fields'><input name='reviewer_name' maxlength='60' required placeholder='Your name or pen name' aria-label='Your name or pen name'>" +
      "<select name='rating' aria-label='Star rating'><option value='5'>★★★★★ — Excellent</option><option value='4'>★★★★☆ — Very good</option><option value='3'>★★★☆☆ — Good</option><option value='2'>★★☆☆☆ — Fair</option><option value='1'>★☆☆☆☆ — Poor</option></select></div>" +
      "<textarea name='review_text' minlength='10' maxlength='1000' required placeholder='Share your thoughts about this book…' aria-label='Your review'></textarea>" +
      "<input class='review-honeypot' name='website' tabindex='-1' autocomplete='off' aria-hidden='true'>" +
      "<button type='submit'>Submit a review</button><p class='review-message' role='status' aria-live='polite'></p></form>" +
      "<p class='review-note'>Reviews are checked before appearing publicly.</p>";
    card.appendChild(section);
    const feed = section.querySelector(".review-feed");
    const summary = section.querySelector(".review-summary");
    const form = section.querySelector("form");
    const output = section.querySelector(".review-message");
    const button = form.querySelector("button");
    loadReviews(productId, feed, summary);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (form.elements.website.value) return;
      const storageKey = "orbital_review_" + slug;
      const last = Number(localStorage.getItem(storageKey) || 0);
      if (Date.now() - last < 86400000) {
        output.textContent = "A review for this book was already submitted from this browser today.";
        return;
      }
      const reviewerName = form.elements.reviewer_name.value.trim();
      const reviewText = form.elements.review_text.value.trim();
      const rating = Number(form.elements.rating.value);
      if (reviewerName.length < 2 || reviewText.length < 10) {
        output.textContent = "Please add your name and a review of at least 10 characters.";
        return;
      }
      button.disabled = true;
      output.textContent = "Submitting your review…";
      try {
        const response = await fetch(SUPABASE_URL + "/rest/v1/orbital_book_reviews", {
          method:"POST",
          headers:{...headers,Prefer:"return=minimal"},
          body:JSON.stringify({product_id:productId,reviewer_name:reviewerName,rating,review_text:reviewText,status:"pending"})
        });
        if (!response.ok) throw new Error("The review could not be submitted. Please try again.");
        localStorage.setItem(storageKey, String(Date.now()));
        form.reset();
        output.textContent = "Thank you. Your review has been submitted for approval.";
      } catch (error) {
        output.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
  }

  function observeCards() {
    const grid = document.getElementById("catalogue-grid");
    if (!grid) return;
    const scan = () => grid.querySelectorAll(".card[data-product-id]").forEach(attachReviewPanel);
    new MutationObserver(scan).observe(grid, {childList:true,subtree:true});
    scan();
  }
  recordVisit();
  observeCards();
})();
