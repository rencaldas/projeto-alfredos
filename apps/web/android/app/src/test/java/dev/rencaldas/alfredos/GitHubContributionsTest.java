package dev.rencaldas.alfredos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class GitHubContributionsTest {
    private static String day(String id, String date, int level) {
        return "<td tabindex=\"0\" data-ix=\"0\" style=\"width: 10px\" data-date=\"" + date + "\" id=\"" + id
            + "\" data-level=\"" + level + "\" role=\"gridcell\" class=\"ContributionCalendar-day\"></td>";
    }

    private static String tip(String id, String text) {
        return "<tool-tip id=\"tooltip-x\" for=\"" + id + "\" popover=\"manual\" class=\"sr-only\">" + text + "</tool-tip>";
    }

    private static final String HTML = "<h2 class=\"f4 text-normal mb-2\">\n      1,204\n      contributions\n        in the last year\n    </h2>"
        + "<table>"
        + day("c-0-2", "2026-12-09", 2) + day("c-0-0", "2026-12-07", 1) + day("c-0-1", "2026-12-08", 0)
        + day("c-0-3", "2026-12-10", 4) + day("c-0-4", "2026-12-11", 0)
        + "<td class=\"ContributionCalendar-label\">Mon</td>"
        + "</table>"
        + tip("c-0-0", "3 contributions on December 7th.") + tip("c-0-1", "No contributions on December 8th.")
        + tip("c-0-2", "1 contribution on December 9th.") + tip("c-0-3", "1,020 contributions on December 10th.")
        + tip("c-0-4", "No contributions on December 11th.");

    @Test
    public void readsDaysInOrderWithCountsAndTotal() {
        GitHubContributions.Data data = GitHubContributions.parse("alguem", HTML, 1L);
        assertEquals(5, data.days.size());
        assertEquals("2026-12-07", data.days.get(0).date);
        assertEquals(3, data.days.get(0).count);
        assertEquals(1, data.days.get(2).count);
        assertEquals(1020, data.days.get(3).count);
        assertEquals(4, data.days.get(3).level);
        assertEquals(1204, data.total);
    }

    @Test
    public void streakIgnoresAnEmptyTodayButStopsAtAGap() {
        GitHubContributions.Data data = GitHubContributions.parse("alguem", HTML, 1L);
        // 11/12 vazio (hoje), 10 e 9 com contribuições, 8 vazio.
        assertEquals(2, data.streak());
    }

    @Test
    public void totalFallsBackToTheSumOfDays() {
        String html = day("a", "2026-01-01", 1) + day("b", "2026-01-02", 2)
            + tip("a", "2 contributions on January 1st.") + tip("b", "5 contributions on January 2nd.");
        assertEquals(7, GitHubContributions.parse("alguem", html, 1L).total);
    }

    @Test
    public void validatesUsernames() {
        assertTrue(GitHubContributions.USERNAME.matcher("rencaldas").matches());
        assertTrue(GitHubContributions.USERNAME.matcher("a-b-1").matches());
        assertFalse(GitHubContributions.USERNAME.matcher("-x").matches());
        assertFalse(GitHubContributions.USERNAME.matcher("../etc").matches());
        assertFalse(GitHubContributions.USERNAME.matcher("a b").matches());
    }
}
