<script setup lang="ts">
import TextPage from '@/components/TextPage.vue'
import { askAgain } from '@/composables/useConsent'
</script>

<template>
  <TextPage title="Privacy">
    <template #lede>No accounts, no ads, and no analytics unless you say yes. Last updated December 27, 2026.</template>

    <section>
      <h2>Analytics, only if you accept</h2>
      <p>If you choose Accept, this site loads Google Analytics to count visits. Google then receives the address of each page you open here, the site that sent you, your browser and device type, and your approximate location, which it works out from your network address. Addresses on this site include the election and the county or precinct you pick, so Google receives those too. Its advertising features are turned off here.</p>
      <p>It sets cookies named <code>_ga</code> and <code>_ga_CWEHQPGMV8</code>, which last up to two years. They’re shared with mrballistic.com and its other sites, so a visit there and a visit here can be counted as one person. Google explains <a href="https://policies.google.com/technologies/partner-sites">how it uses this information</a>.</p>
      <p>If you choose Decline, or don’t answer, nothing goes to Google and no analytics cookies are set.</p>
    </section>

    <section>
      <h2>Changing your mind</h2>
      <p>Open <button type="button" class="inline" @click="askAgain">Cookie settings</button> here or at the bottom of any page. Declining stops Google Analytics at once. It doesn’t remove cookies already set; you can delete those in your browser’s settings.</p>
    </section>

    <section>
      <h2>What stays on your device</h2>
      <p>Your browser remembers two things for this site: whether you chose dusk or day, and your answer about analytics. Neither is sent to us.</p>
    </section>

    <section>
      <h2>What our server records</h2>
      <p>Like most web servers, ours logs each request: the address asked for, the time, the browser, the page that linked to it, and a network address. The address can include the election or place you picked, because links here carry them. Logs are kept for about two weeks and used to keep the site running.</p>
      <p>Traffic passes through Cloudflare, which protects the site and handles your network address under <a href="https://www.cloudflare.com/privacypolicy/">its own privacy policy</a>.</p>
    </section>

    <section>
      <h2>About the election data</h2>
      <p>Everything on the maps is a vote total for a place. This site has no voter records and says nothing about how any person voted.</p>
    </section>

    <section>
      <h2>Questions</h2>
      <p>Ask <a href="https://github.com/mrballistic/texas-votes/issues">on GitHub</a>, where questions are public, or find Todd Greco at <a href="https://mrballistic.com">mrballistic.com</a>. If this policy changes, the date at the top changes too.</p>
    </section>
  </TextPage>
</template>

<style scoped>
.inline { padding: 0; color: var(--link); text-decoration: underline; text-underline-offset: 0.2em; }
code { font-size: 0.9em; }
</style>
