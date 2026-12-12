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

module.exports = {
    // calls callback exactly once, even if yt2009 never answers
    "getData": function(id, fetchData, callback) {
        let done = false
        let finish = (data) => {
            if(done) return;
            done = true
            clearTimeout(timer)
            if(!data || data.error) {
                basicData(id).then(callback)
            } else {
                callback(data)
            }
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
})
</script>`
        return code.includes("</body>")
             ? code.replace("</body>", () => script + "</body>")
             : code + script
    }
}
