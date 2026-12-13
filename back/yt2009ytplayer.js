// Shows the official YouTube embed inside the normal yt2009 watch page
const fetch = require("node-fetch")

// basic title/author from YouTube's public oEmbed, placeholders if that fails too
async function basicData(id) {
    let info = {}
    try {
        let r = await fetch("https://www.youtube.com/oembed?format=json&url="
            + encodeURIComponent("https://www.youtube.com/watch?v=" + id), {timeout: 4000})
        info = await r.json()
    } catch(error) {}
    return {
        "id": id,
        "placeholder": true,
        "title": info.title || "YouTube video",
        "author_name": info.author_name || "unknown",
        "author_url": "#",
        "author_img": "/assets/site-assets/default.png",
        "author_id": "",
        "description": "",
        "viewCount": "0",
        "upload": "",
        "tags": [],
        "related": [],
        "comments": [],
        "qualities": [],
        "category": "",
        "length": 0,
        "ratings": "0",
        "mp4": "/assets/" + id
    }
}

// comments and details from the official YouTube Data API, related videos from yt2009's search
function apiKey() {
    if(process.env.YT2009_DATA_API_KEY) return process.env.YT2009_DATA_API_KEY;
    try {return require("./config.json").data_api_key} catch(error) {return null}
}

async function api(path, params) {
    let key = apiKey()
    if(!key) return [];
    try {
        let query = new URLSearchParams(Object.assign({}, params, {"key": key}))
        let r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${query}`, {timeout: 5000})
        let json = await r.json()
        if(json.error) {console.log("[ytplayer] data api:", path, json.error.message)}
        return json.items || []
    } catch(error) {
        console.log("[ytplayer] data api request failed:", path)
        return []
    }
}

// other people's text goes into the page, so don't let it become HTML
function clean(text) {
    return String(text || "").replace(/</g, "\u2039").replace(/>/g, "\u203a")
           .replace(/"/g, "\u201d").replace(/'/g, "\u2019").replace(/\$/g, "\uff04")
}

function ago(date) {
    let seconds = (Date.now() - new Date(date).getTime()) / 1000
    let units = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600]]
    for(let [name, size] of units) {
        let n = Math.floor(seconds / size)
        if(n >= 1) return `${n} ${name}${n > 1 ? "s" : ""} ago`;
    }
    return "1 hour ago"
}

async function addDetails(data, id) {
    let video = (await api("videos", {"part": "snippet,statistics,contentDetails", "id": id}))[0]
    if(!video) return;
    let t = video.contentDetails.duration.match(/(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) || []
    data.title = clean(video.snippet.title)
    data.author_name = clean(video.snippet.channelTitle)
    data.author_url = "/channel/" + clean(video.snippet.channelId)
    data.description = clean(video.snippet.description)
    data.viewCount = video.statistics.viewCount || "0"
    data.upload = video.snippet.publishedAt
    data.tags = (video.snippet.tags || []).map(clean)
    data.length = (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0)
}

async function addComments(data, id) {
    let threads = await api("commentThreads", {
        "part": "snippet", "videoId": id, "maxResults": "20",
        "order": "relevance", "textFormat": "plainText"
    })
    data.comments = threads.map(thread => {
        let c = thread.snippet.topLevelComment.snippet
        return {
            "authorName": clean(c.authorDisplayName).replace(/^@/, ""),
            "authorUrl": "/channel/" + clean((c.authorChannelId || {}).value),
            "content": clean(c.textDisplay),
            "likes": c.likeCount || 0,
            "time": ago(c.publishedAt)
        }
    })
}

function addRelated(data, id) {
    return new Promise(resolve => {
        let timer = setTimeout(resolve, 5000)
        try {
            require("./yt2009search").get_search(data.title, "", "", (results) => {
                clearTimeout(timer)
                data.related = (results || [])
                .filter(v => v.type == "video" && v.id !== id)
                .slice(0, 20)
                .map(v => ({
                    "id": v.id,
                    "title": v.title,
                    "length": v.time || "0:00",
                    "views": String(v.views || "0"),
                    "creatorName": v.author_name || "",
                    "creatorUrl": v.author_url || "#"
                }))
                resolve()
            }, "ytplayer", false)
        } catch(error) {
            clearTimeout(timer)
            resolve()
        }
    })
}

// only fills in what yt2009 couldn't get itself
async function fillMissing(data, id) {
    try {
        if(data.placeholder) {await addDetails(data, id)}
        let jobs = []
        if(!data.comments || !data.comments.length) {jobs.push(addComments(data, id))}
        if((!data.related || !data.related.length) && data.title !== "YouTube video") {
            jobs.push(addRelated(data, id))
        }
        await Promise.all(jobs)
    } catch(error) {
        console.log("[ytplayer]", error.message)
    }
    return data
}

module.exports = {
    "api": api,
    "clean": clean,
    "ago": ago,

    // calls callback exactly once, even if yt2009 never answers
    "getData": function(id, fetchData, callback) {
        let done = false
        let finish = (data) => {
            if(done) return;
            done = true
            clearTimeout(timer)
            let base = (!data || data.error) ? basicData(id) : Promise.resolve(data)
            base.then(d => fillMissing(d, id)).then(callback)
        }
        let timer = setTimeout(() => finish(null), 8000)
        fetchData(finish)
    },

    "swapPlayer": function(code, id) {
        let safeId = id.replace(/[^\w-]/g, "")
        // stop the old player from asking this server for the video file
        code = code.replace(/<source [^>]*>(\s*<\/source>)?/g, "")
        // don't start the yt2009 player, its popups would cover the embed
        code = code.replace(/initPlayer\([^\n]*\)/g, "void 0")
        let script = `<script>
window.addEventListener("load", function() {
    var box = document.getElementById("watch-player-div")
    if(!box) return;
    box.innerHTML = '<iframe width="640" height="385" frameborder="0" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube.com/embed/${safeId}"></iframe>'
    // the "change player size" button next to the title
    var button = document.getElementById("watch-longform-player")
    var area = document.getElementById("watch-this-vid")
    if(!button || !area) return;
    button.className += " not-pos-exclude"
    var wide = false
    button.onclick = function() {
        wide = !wide
        var frame = box.getElementsByTagName("iframe")[0]
        frame.width = wide ? 960 : 640
        frame.height = wide ? 540 : 385
        // yt2009's own stylesheet moves the sidebar down for this class
        area.parentNode.classList.toggle("watch-wide-mode", wide)
        box.style.width = wide ? "960px" : ""
        box.style.height = wide ? "540px" : ""
    }
})
</script>`
        return code.includes("</body>")
             ? code.replace("</body>", () => script + "</body>")
             : code + script
    }
}
